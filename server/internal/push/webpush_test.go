package push

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"math/big"
	"strings"
	"testing"
	"time"
)

func mustB64(t *testing.T, s string) []byte {
	t.Helper()
	b, err := unb64(s)
	if err != nil {
		t.Fatalf("%q: %v", s, err)
	}
	return b
}

// RFC 8291 Appendix A, replayed: the same keys and salt must give the same
// bytes, header and ciphertext alike.
func TestEncryptMatchesRFC8291(t *testing.T) {
	asPriv, err := ecdh.P256().NewPrivateKey(mustB64(t, "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"))
	if err != nil {
		t.Fatal(err)
	}
	got, err := encrypt(
		[]byte("When I grow up, I want to be a watermelon"),
		mustB64(t, "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"),
		mustB64(t, "BTBZMqHH6r4Tts7J_aSIgg"),
		asPriv,
		mustB64(t, "DGv6ra1nlYgDCS1FRnbzlw"),
	)
	if err != nil {
		t.Fatal(err)
	}
	header := mustB64(t, "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8")
	ciphertext := mustB64(t, "8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ")
	want := append(append([]byte{}, header...), ciphertext...)
	if !bytes.Equal(got, want) {
		t.Fatalf("encrypt:\n got %x\nwant %x", got, want)
	}
}

// decrypt is the browser's half (RFC 8291 §3.4 from the receiving side):
// what a test's push service uses to read what the server sent.
func decrypt(t *testing.T, body []byte, ua *ecdh.PrivateKey, authSecret []byte) []byte {
	t.Helper()
	if len(body) < 86 || binary.BigEndian.Uint32(body[16:20]) != recordSize || body[20] != 65 {
		t.Fatalf("not an aes128gcm header: %x", body[:min(len(body), 86)])
	}
	salt, asPublic := body[:16], body[21:86]
	as, err := ecdh.P256().NewPublicKey(asPublic)
	if err != nil {
		t.Fatal(err)
	}
	secret, err := ua.ECDH(as)
	if err != nil {
		t.Fatal(err)
	}
	prkKey, _ := hkdf.Extract(sha256.New, secret, authSecret)
	ikm, _ := hkdf.Expand(sha256.New, prkKey, "WebPush: info\x00"+string(ua.PublicKey().Bytes())+string(asPublic), 32)
	prk, _ := hkdf.Extract(sha256.New, ikm, salt)
	cek, _ := hkdf.Expand(sha256.New, prk, "Content-Encoding: aes128gcm\x00", 16)
	nonce, _ := hkdf.Expand(sha256.New, prk, "Content-Encoding: nonce\x00", 12)
	block, _ := aes.NewCipher(cek)
	gcm, _ := cipher.NewGCM(block)
	plain, err := gcm.Open(nil, nonce, body[86:], nil)
	if err != nil {
		t.Fatalf("decrypt: %v", err)
	}
	if plain[len(plain)-1] != 0x02 {
		t.Fatalf("last record delimiter %x, want 02", plain[len(plain)-1])
	}
	return plain[:len(plain)-1]
}

func TestEncryptRoundTripsWithFreshKeys(t *testing.T) {
	ua, _ := ecdh.P256().GenerateKey(rand.Reader)
	as, _ := ecdh.P256().GenerateKey(rand.Reader)
	auth := make([]byte, 16)
	salt := make([]byte, 16)
	_, _ = rand.Read(auth)
	_, _ = rand.Read(salt)
	body, err := encrypt([]byte(`{"title":"Anna"}`), ua.PublicKey().Bytes(), auth, as, salt)
	if err != nil {
		t.Fatal(err)
	}
	if got := decrypt(t, body, ua, auth); string(got) != `{"title":"Anna"}` {
		t.Fatalf("round trip: %q", got)
	}
	if _, err := encrypt(make([]byte, maxPayload+1), ua.PublicKey().Bytes(), auth, as, salt); err == nil {
		t.Fatal("a payload over the push service's limit was encrypted")
	}
}

// testVAPID is a fresh key pair in the env vars' own encoding.
func testVAPID(t *testing.T) (public, private string) {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := key.Bytes()
	point, _ := key.PublicKey.Bytes()
	return b64.EncodeToString(point), b64.EncodeToString(raw)
}

// The VAPID header verifies with the public key it carries, for the push
// service's origin, and expires within RFC 8292's day.
func TestVAPIDAuthorizationVerifies(t *testing.T) {
	public, private := testVAPID(t)
	v, err := parseVAPID(public, private, "https://wattroom.example")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Unix(1_800_000_000, 0)
	header, err := v.authorization("https://fcm.googleapis.com/fcm/send/abc:def", now)
	if err != nil {
		t.Fatal(err)
	}
	token, key, ok := strings.Cut(strings.TrimPrefix(header, "vapid t="), ", k=")
	if !ok || key != public {
		t.Fatalf("header %q", header)
	}
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		t.Fatalf("token %q", token)
	}
	var claims struct {
		Aud string `json:"aud"`
		Exp int64  `json:"exp"`
		Sub string `json:"sub"`
	}
	if err := json.Unmarshal(mustB64(t, parts[1]), &claims); err != nil {
		t.Fatal(err)
	}
	if claims.Aud != "https://fcm.googleapis.com" || claims.Sub != "https://wattroom.example" ||
		claims.Exp <= now.Unix() || claims.Exp > now.Add(24*time.Hour).Unix() {
		t.Fatalf("claims %+v", claims)
	}
	pub, err := ecdsa.ParseUncompressedPublicKey(elliptic.P256(), mustB64(t, public))
	if err != nil {
		t.Fatal(err)
	}
	sig := mustB64(t, parts[2])
	digest := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	if len(sig) != 64 || !ecdsa.Verify(pub, digest[:], new(big.Int).SetBytes(sig[:32]), new(big.Int).SetBytes(sig[32:])) {
		t.Fatal("the VAPID signature does not verify")
	}
}

func TestVAPIDRefusesMismatchedKeys(t *testing.T) {
	public, _ := testVAPID(t)
	_, private := testVAPID(t)
	if _, err := parseVAPID(public, private, "https://wattroom.example"); err == nil {
		t.Fatal("a public key from another pair was accepted")
	}
	if _, err := parseVAPID(public, "not base64!", "https://wattroom.example"); err == nil {
		t.Fatal("a private key that is not base64url was accepted")
	}
}

// The server posts only to the push services browsers use: the endpoint is
// the browser's to name, so anything else would be a URL a rider chose.
func TestAllowedEndpoint(t *testing.T) {
	for endpoint, want := range map[string]bool{
		"https://fcm.googleapis.com/fcm/send/abc":                 true,
		"https://updates.push.services.mozilla.com/wpush/v2/abc":  true,
		"https://wns2-db5p.notify.windows.com/w/?token=abc":       true,
		"https://web.push.apple.com/QGuQyavXutnMHvEo":             true,
		"http://fcm.googleapis.com/fcm/send/abc":                  false,
		"https://fcm.googleapis.com:8443/fcm/send/abc":            false,
		"https://user@fcm.googleapis.com/fcm/send/abc":            false,
		"https://evil.example/fcm.googleapis.com":                 false,
		"https://fcm.googleapis.com.evil.example/x":               false,
		"https://notify.windows.com.evil.example/x":               false,
		"https://localhost/x":                                     false,
		"https://169.254.169.254/latest/meta-data":                false,
		"https://web.push.apple.com/" + strings.Repeat("a", 1100): false,
	} {
		if got := allowedEndpoint(endpoint); got != want {
			t.Errorf("allowedEndpoint(%.60q) = %v, want %v", endpoint, got, want)
		}
	}
}
