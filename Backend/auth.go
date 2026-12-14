package main

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"os"
	"sort"
	"sync"
	"time"

	"golang.org/x/crypto/bcrypt"
)

// ===== User store (persist ke users.json; nanti bisa pindah ke DB) =====
type User struct {
	Email    string
	Name     string
	Role     string // Admin | Operator | Viewer
	Active   bool
	passHash []byte
}

var (
	users     = map[string]*User{}
	usersMu   sync.Mutex
	usersFile = "users.json"
)

type userRecord struct {
	Email    string `json:"email"`
	Name     string `json:"name"`
	Role     string `json:"role"`
	Active   bool   `json:"active"`
	PassHash string `json:"pass_hash"`
}

func validRole(role string) bool {
	return role == "Admin" || role == "Operator" || role == "Viewer"
}

// seedUsers: load dari users.json kalau ada, kalau tidak seed awal lalu simpan.
func seedUsers() {
	if data, err := os.ReadFile(usersFile); err == nil {
		var recs []userRecord
		if json.Unmarshal(data, &recs) == nil && len(recs) > 0 {
			usersMu.Lock()
			for _, r := range recs {
				h, _ := base64.StdEncoding.DecodeString(r.PassHash)
				users[r.Email] = &User{Email: r.Email, Name: r.Name, Role: r.Role, Active: r.Active, passHash: h}
			}
			usersMu.Unlock()
			return
		}
	}
	seed := []struct {
		email, name, role, pass string
		active                  bool
	}{
		{"admin@despro.test", "Admin Lab", "Admin", "admin123", true},
		{"nadia@despro.test", "Nadia Pratama", "Operator", "operator123", true},
		{"raka@despro.test", "Raka Fadli", "Viewer", "viewer123", true},
		{"siti@despro.test", "Siti Ramadhani", "Viewer", "viewer123", false},
	}
	usersMu.Lock()
	for _, s := range seed {
		h, _ := bcrypt.GenerateFromPassword([]byte(s.pass), bcrypt.DefaultCost)
		users[s.email] = &User{Email: s.email, Name: s.name, Role: s.role, Active: s.active, passHash: h}
	}
	usersMu.Unlock()
	saveUsers()
}

func saveUsers() {
	usersMu.Lock()
	recs := make([]userRecord, 0, len(users))
	for _, u := range users {
		recs = append(recs, userRecord{u.Email, u.Name, u.Role, u.Active, base64.StdEncoding.EncodeToString(u.passHash)})
	}
	usersMu.Unlock()
	data, _ := json.MarshalIndent(recs, "", "  ")
	_ = os.WriteFile(usersFile, data, 0600)
}

func getUser(email string) *User {
	usersMu.Lock()
	u := users[email]
	usersMu.Unlock()
	return u
}

// ===== Session =====
type Session struct {
	Email  string
	Expiry time.Time
}

var (
	sessions   = map[string]*Session{}
	sessionsMu sync.Mutex
	cookieName = "despro_session"
)

func newToken() string {
	b := make([]byte, 32)
	rand.Read(b)
	return hex.EncodeToString(b)
}
func createSession(email string) string {
	tok := newToken()
	sessionsMu.Lock()
	sessions[tok] = &Session{Email: email, Expiry: time.Now().Add(8 * time.Hour)}
	sessionsMu.Unlock()
	return tok
}
func userFromRequest(r *http.Request) *User {
	c, err := r.Cookie(cookieName)
	if err != nil {
		return nil
	}
	sessionsMu.Lock()
	s := sessions[c.Value]
	sessionsMu.Unlock()
	if s == nil || time.Now().After(s.Expiry) {
		return nil
	}
	return getUser(s.Email)
}
func writeUser(w http.ResponseWriter, u *User) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]string{"email": u.Email, "name": u.Name, "role": u.Role})
}

// ===== Auth handlers =====
func loginHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "POST saja", http.StatusMethodNotAllowed)
		return
	}
	var req struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "body JSON invalid", http.StatusBadRequest)
		return
	}
	u := getUser(req.Email)
	if u == nil || !u.Active || bcrypt.CompareHashAndPassword(u.passHash, []byte(req.Password)) != nil {
		http.Error(w, "Email atau kata sandi salah", http.StatusUnauthorized)
		return
	}
	tok := createSession(u.Email)
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: tok, Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode, MaxAge: 8 * 3600})
	writeUser(w, u)
}
func logoutHandler(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(cookieName); err == nil {
		sessionsMu.Lock()
		delete(sessions, c.Value)
		sessionsMu.Unlock()
	}
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: "", Path: "/", MaxAge: -1})
	w.WriteHeader(http.StatusOK)
}
func meHandler(w http.ResponseWriter, r *http.Request) {
	u := userFromRequest(r)
	if u == nil {
		http.Error(w, "belum login", http.StatusUnauthorized)
		return
	}
	writeUser(w, u)
}
func requireRole(next http.Handler, roles ...string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u := userFromRequest(r)
		if u == nil {
			http.Error(w, "belum login", http.StatusUnauthorized)
			return
		}
		for _, role := range roles {
			if u.Role == role {
				next.ServeHTTP(w, r)
				return
			}
		}
		http.Error(w, "role tidak diizinkan", http.StatusForbidden)
	})
}

// ===== Manajemen akun (Admin-only) =====
func usersListHandler(w http.ResponseWriter, r *http.Request) {
	usersMu.Lock()
	list := make([]map[string]interface{}, 0, len(users))
	for _, u := range users {
		list = append(list, map[string]interface{}{"email": u.Email, "name": u.Name, "role": u.Role, "active": u.Active})
	}
	usersMu.Unlock()
	sort.Slice(list, func(i, j int) bool { return list[i]["email"].(string) < list[j]["email"].(string) })
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(list)
}
func usersCreateHandler(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email, Name, Role, Password string
		Active                      bool
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil || req.Email == "" || req.Name == "" || req.Password == "" || !validRole(req.Role) {
		http.Error(w, "data tidak lengkap / role tidak valid", http.StatusBadRequest)
		return
	}
	if getUser(req.Email) != nil {
		http.Error(w, "email sudah terdaftar", http.StatusConflict)
		return
	}
	h, _ := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	usersMu.Lock()
	users[req.Email] = &User{Email: req.Email, Name: req.Name, Role: req.Role, Active: req.Active, passHash: h}
	usersMu.Unlock()
	saveUsers()
	w.WriteHeader(http.StatusOK)
}
func usersUpdateHandler(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email, Name, Role, Password string
		Active                      bool
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil || req.Email == "" || !validRole(req.Role) {
		http.Error(w, "data tidak valid", http.StatusBadRequest)
		return
	}
	u := getUser(req.Email)
	if u == nil {
		http.Error(w, "akun tidak ditemukan", http.StatusNotFound)
		return
	}
	usersMu.Lock()
	if req.Name != "" {
		u.Name = req.Name
	}
	u.Role = req.Role
	u.Active = req.Active
	usersMu.Unlock()
	if req.Password != "" {
		h, _ := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
		usersMu.Lock()
		u.passHash = h
		usersMu.Unlock()
	}
	saveUsers()
	w.WriteHeader(http.StatusOK)
}
func usersDeleteHandler(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email string `json:"email"`
	}
	if json.NewDecoder(r.Body).Decode(&req) != nil || req.Email == "" {
		http.Error(w, "email wajib", http.StatusBadRequest)
		return
	}
	if me := userFromRequest(r); me != nil && me.Email == req.Email {
		http.Error(w, "tidak bisa menghapus akun sendiri", http.StatusBadRequest)
		return
	}
	usersMu.Lock()
	delete(users, req.Email)
	usersMu.Unlock()
	saveUsers()
	w.WriteHeader(http.StatusOK)
}
