package dms

import (
	"log/slog"
	"net/http"
	"testing"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/natrontech/wattroom/server/internal/store"
)

type pushed struct {
	to, from pgtype.UUID
	name     string
	poke     bool
}

type heardPushes []pushed

func (h *heardPushes) DirectMessage(to, from pgtype.UUID, fromName string, poke bool) {
	*h = append(*h, pushed{to, from, fromName, poke})
}

// A line and a poke each push the recipient, naming the sender; a line the
// friendship gate refused pushes nobody.
func TestSendAndPokePushTheRecipient(t *testing.T) {
	_, st, users := setup(t)
	var heard heardPushes
	svc := New(st, users, nil, slog.New(slog.DiscardHandler))
	svc.SetPusher(&heard)
	mux := http.NewServeMux()
	svc.Register(mux)
	alice, bob, cara := users.ByToken["alice"], users.ByToken["bob"], users.ByToken["cara"]

	if status, _ := call(t, mux, "alice", http.MethodPost, "/api/dms/"+store.UUIDString(bob.ID), `{"text":"ride at six?"}`); status != http.StatusOK {
		t.Fatalf("send: %d", status)
	}
	if status, _ := call(t, mux, "alice", http.MethodPost, "/api/dms/"+store.UUIDString(bob.ID)+"/poke", `{}`); status != http.StatusOK {
		t.Fatalf("poke: %d", status)
	}
	if status, _ := call(t, mux, "alice", http.MethodPost, "/api/dms/"+store.UUIDString(cara.ID), `{"text":"hi"}`); status != http.StatusForbidden {
		t.Fatalf("send to a stranger: %d", status)
	}
	want := heardPushes{{bob.ID, alice.ID, "alice", false}, {bob.ID, alice.ID, "alice", true}}
	if len(heard) != len(want) || heard[0] != want[0] || heard[1] != want[1] {
		t.Fatalf("pushed %+v, want %+v", heard, want)
	}
}
