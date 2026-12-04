package push

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// recordSize is the one record a push carries (RFC 8188 §2.1): a payload
// is a few hundred bytes, far under it.
const recordSize = 4096

// maxPayload keeps the encrypted body under the 4096 octets every push
// service must accept (RFC 8030 §7.2): 86 of header, 16 of tag, 1 delimiter.
const maxPayload = 3993

var b64 = base64.RawURLEncoding

// unb64 reads base64url with or without its padding, as keys arrive both ways.
func unb64(s string) ([]byte, error) { return b64.DecodeString(strings.TrimRight(s, "=")) }

// encrypt is RFC 8291's aes128gcm for one record, with the server's one-off
// key and salt handed in so the RFC's own example can be replayed.
func encrypt(plaintext, uaPublic, authSecret []byte, as *ecdh.PrivateKey, salt []byte) ([]byte, error) {
	if len(plaintext) > maxPayload {
		return nil, fmt.Errorf("push payload of %d bytes is over %d", len(plaintext), maxPayload)
	}
	if len(authSecret) != 16 || len(salt) != 16 {
		return nil, errors.New("push auth secret and salt are 16 bytes each")
	}
	ua, err := ecdh.P256().NewPublicKey(uaPublic)
	if err != nil {
		return nil, fmt.Errorf("push subscription key: %w", err)
	}
	secret, err := as.ECDH(ua)
	if err != nil {
		return nil, err
	}
	asPublic := as.PublicKey().Bytes()
	// §3.3: the auth secret and both public keys go into the key.
	prkKey, err := hkdf.Extract(sha256.New, secret, authSecret)
	if err != nil {
		return nil, err
	}
	keyInfo := "WebPush: info\x00" + string(uaPublic) + string(asPublic)
	ikm, err := hkdf.Expand(sha256.New, prkKey, keyInfo, 32)
	if err != nil {
		return nil, err
	}
	// §3.4, which is RFC 8188 §2.2 and §2.3 with this IKM.
	prk, err := hkdf.Extract(sha256.New, ikm, salt)
	if err != nil {
		return nil, err
	}
	cek, err := hkdf.Expand(sha256.New, prk, "Content-Encoding: aes128gcm\x00", 16)
	if err != nil {
		return nil, err
	}
	nonce, err := hkdf.Expand(sha256.New, prk, "Content-Encoding: nonce\x00", 12)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(cek)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	// The header (RFC 8188 §2.1): salt, record size, and the key id, which
	// RFC 8291 §4 makes the server's public key.
	out := make([]byte, 0, 86+len(plaintext)+1+gcm.Overhead())
	out = append(out, salt...)
	out = binary.BigEndian.AppendUint32(out, recordSize)
	out = append(out, 65) // an uncompressed P-256 point, always 65 bytes
	out = append(out, asPublic...)
	// One record, so it is the last: its delimiter is 0x02, and no padding.
	padded := append(append(make([]byte, 0, len(plaintext)+1), plaintext...), 0x02)
	return gcm.Seal(out, nonce, padded, nil), nil
}

// vapid is the server's identity to push services (RFC 8292).
type vapid struct {
	key *ecdsa.PrivateKey
	// The public key as browsers take it: base64url of the uncompressed point.
	public  string
	subject string
}

// parseVAPID reads the key pair as `web-push generate-vapid-keys` prints it:
// base64url of the raw private scalar and of the uncompressed public point.
func parseVAPID(public, private, subject string) (*vapid, error) {
	raw, err := unb64(private)
	if err != nil {
		return nil, fmt.Errorf("VAPID private key is not base64url: %w", err)
	}
	key, err := ecdsa.ParseRawPrivateKey(elliptic.P256(), raw)
	if err != nil {
		return nil, fmt.Errorf("VAPID private key: %w", err)
	}
	point, err := key.PublicKey.Bytes()
	if err != nil {
		return nil, err
	}
	given, err := unb64(public)
	if err != nil || !bytes.Equal(given, point) {
		return nil, errors.New("VAPID public key does not belong to the private key")
	}
	return &vapid{key: key, public: b64.EncodeToString(point), subject: subject}, nil
}

// authorization is the header for one push to endpoint (RFC 8292 §3): a
// JWT for the push service's origin, signed ES256, and the public key.
func (v *vapid) authorization(endpoint string, now time.Time) (string, error) {
	u, err := url.Parse(endpoint)
	if err != nil {
		return "", err
	}
	claims, err := json.Marshal(map[string]any{
		"aud": u.Scheme + "://" + u.Host,
		// Under the 24 hours RFC 8292 §2 allows.
		"exp": now.Add(12 * time.Hour).Unix(),
		"sub": v.subject,
	})
	if err != nil {
		return "", err
	}
	signing := b64.EncodeToString([]byte(`{"typ":"JWT","alg":"ES256"}`)) + "." + b64.EncodeToString(claims)
	digest := sha256.Sum256([]byte(signing))
	r, s, err := ecdsa.Sign(rand.Reader, v.key, digest[:])
	if err != nil {
		return "", err
	}
	// JWS wants r and s side by side, 32 bytes each (RFC 7518 §3.4).
	sig := make([]byte, 64)
	r.FillBytes(sig[:32])
	s.FillBytes(sig[32:])
	return "vapid t=" + signing + "." + b64.EncodeToString(sig) + ", k=" + v.public, nil
}

// errGone is a push service saying the subscription no longer exists.
var errGone = errors.New("push subscription gone")

// pushHosts are the push services browsers subscribe through. The endpoint
// comes from the browser, so the server only ever posts to these: anything
// else would make the server fetch a URL a rider typed.
var pushHosts = []string{
	"fcm.googleapis.com",         // Chrome, and Edge and Opera on Android
	".push.services.mozilla.com", // Firefox
	".notify.windows.com",        // Edge on Windows
	".push.apple.com",            // Safari, and home-screen apps on iOS
}

// allowedEndpoint is an https URL on a known push service, with no port,
// credentials or fragment to smuggle anything through.
func allowedEndpoint(raw string) bool {
	if len(raw) > 1024 {
		return false
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" || u.Fragment != "" {
		return false
	}
	host := strings.ToLower(u.Hostname())
	for _, h := range pushHosts {
		if host == h || (strings.HasPrefix(h, ".") && strings.HasSuffix(host, h)) {
			return true
		}
	}
	return false
}

// deliver posts one encrypted message (RFC 8030 §5). ttl is how long the
// push service may hold it for a browser that is offline.
func (s *Service) deliver(ctx context.Context, sub target, body []byte, ttl time.Duration, urgency string) error {
	if !s.endpointOK(sub.endpoint) {
		return errGone
	}
	as, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		return err
	}
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return err
	}
	payload, err := encrypt(body, sub.p256dh, sub.auth, as, salt)
	if err != nil {
		return err
	}
	auth, err := s.vapid.authorization(sub.endpoint, s.now())
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, sub.endpoint, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", auth)
	req.Header.Set("Content-Encoding", "aes128gcm")
	req.Header.Set("Content-Type", "application/octet-stream")
	req.Header.Set("TTL", strconv.Itoa(int(ttl.Seconds())))
	req.Header.Set("Urgency", urgency)
	resp, err := s.httpc.Do(req)
	if err != nil {
		return err
	}
	_ = resp.Body.Close()
	switch {
	case resp.StatusCode == http.StatusNotFound || resp.StatusCode == http.StatusGone:
		return errGone
	case resp.StatusCode >= 300:
		return fmt.Errorf("push service answered %d", resp.StatusCode)
	}
	return nil
}
