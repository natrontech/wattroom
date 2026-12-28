package auth

import (
	"io"
	"net/http"
	"strings"
	"testing"
)

type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

// What each provider's answer becomes, asked the way a sign-in asks: the code
// is exchanged, then the profile read. An answer that names no account is
// refused: kept, it would be one account for everyone who got such an answer.
func TestProviderIdentities(t *testing.T) {
	const token = `{"access_token":"tok","token_type":"Bearer"}`
	const (
		google = "https://openidconnect.googleapis.com/v1/userinfo"
		github = "https://api.github.com/user"
	)
	for _, tc := range []struct {
		name, provider, token string
		profileURL, profile   string
		status                int
		want                  identity
		refused               string
	}{
		{
			name: "google", provider: "google", token: token, profileURL: google, status: 200,
			profile: `{"sub":"108","name":"Kim Muster","picture":"https://pic.example/k"}`,
			want:    identity{ProviderUserID: "108", DisplayName: "Kim Muster", AvatarURL: "https://pic.example/k"},
		},
		{
			name: "google without an account", provider: "google", token: token, profileURL: google, status: 200,
			profile: `{"name":"Kim Muster"}`, refused: "no id",
		},
		{
			name: "github", provider: "github", token: token, profileURL: github, status: 200,
			profile: `{"id":4711,"login":"kim","name":"Kim Muster","avatar_url":"https://pic.example/k"}`,
			want:    identity{ProviderUserID: "4711", DisplayName: "Kim Muster", AvatarURL: "https://pic.example/k"},
		},
		{
			name: "github without a name goes by the login", provider: "github", token: token, profileURL: github, status: 200,
			profile: `{"id":4711,"login":"kim","name":null}`,
			want:    identity{ProviderUserID: "4711", DisplayName: "kim"},
		},
		{
			name: "github without an account", provider: "github", token: token, profileURL: github, status: 200,
			profile: `{"message":"something else"}`, refused: "no id",
		},
		{
			name: "github says no", provider: "github", token: token, profileURL: github, status: 403,
			profile: `{"id":4711,"login":"kim"}`, refused: "returned 403",
		},
		{
			name: "github answers with a page", provider: "github", token: token, profileURL: github, status: 200,
			profile: `<!doctype html>`, refused: "decode identity",
		},
		{
			// The athlete comes with the token: no second request. Its id is past
			// what a float prints without an exponent.
			name: "strava", provider: "strava",
			token: `{"access_token":"tok","token_type":"Bearer","athlete":{"id":123456789,"firstname":"Kim","lastname":"Muster","profile":"https://pic.example/k"}}`,
			want:  identity{ProviderUserID: "123456789", DisplayName: "Kim Muster", AvatarURL: "https://pic.example/k"},
		},
		{
			name: "strava without an athlete", provider: "strava", token: token, refused: "no athlete",
		},
		{
			name: "strava without an account", provider: "strava",
			token: `{"access_token":"tok","token_type":"Bearer","athlete":{"firstname":"Kim"}}`, refused: "no id",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			answer := func(status int, body string) (*http.Response, error) {
				return &http.Response{
					StatusCode: status, Header: http.Header{"Content-Type": {"application/json"}},
					Body: io.NopCloser(strings.NewReader(body)),
				}, nil
			}
			was := http.DefaultTransport
			t.Cleanup(func() { http.DefaultTransport = was })
			http.DefaultTransport = transport(func(r *http.Request) (*http.Response, error) {
				if r.Method == http.MethodPost {
					return answer(http.StatusOK, tc.token)
				}
				if got := r.URL.String(); got != tc.profileURL {
					t.Errorf("read the profile at %q, want %q", got, tc.profileURL)
				}
				if got := r.Header.Get("Authorization"); got != "Bearer tok" {
					t.Errorf("read the profile as %q", got)
				}
				return answer(tc.status, tc.profile)
			})

			key := strings.ToUpper(tc.provider)
			t.Setenv("WATTROOM_OAUTH_"+key+"_ID", "id")
			t.Setenv("WATTROOM_OAUTH_"+key+"_SECRET", "secret")
			p, ok := providersFromEnv("https://wattroom.example")[tc.provider]
			if !ok {
				t.Fatalf("%s is not wired", tc.provider)
			}
			tok, err := p.config.Exchange(oauthCtx(t.Context()), "code")
			if err != nil {
				t.Fatal(err)
			}
			got, err := p.fetch(t.Context(), p.config, tok)
			if tc.refused != "" {
				if err == nil || !strings.Contains(err.Error(), tc.refused) {
					t.Fatalf("got %+v and %v, want a refusal saying %q", got, err, tc.refused)
				}
				return
			}
			if err != nil || got != tc.want {
				t.Fatalf("got %+v, %v; want %+v", got, err, tc.want)
			}
		})
	}
}
