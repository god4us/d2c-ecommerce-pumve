package middleware

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"pumve-backend/internal/response"
)

type rateBucket struct {
	count   int
	resetAt time.Time
}

// MemoryRateLimiter provides a thread-safe fixed-window in-memory rate limiter
// with periodic expired bucket cleanup.
type MemoryRateLimiter struct {
	mu      sync.Mutex
	buckets map[string]*rateBucket
	nowFn   func() time.Time
	ops     uint64
}

func NewMemoryRateLimiter() *MemoryRateLimiter {
	return &MemoryRateLimiter{
		buckets: make(map[string]*rateBucket),
		nowFn:   time.Now,
	}
}

// Allow checks and increments the counter for key within window.
// Returns allowed=true if within maxRequests, otherwise retryAfterSeconds.
func (l *MemoryRateLimiter) Allow(key string, maxRequests int, window time.Duration) (bool, int) {
	now := l.nowFn()
	l.mu.Lock()
	defer l.mu.Unlock()

	l.ops++
	if l.ops%256 == 0 {
		for k, b := range l.buckets {
			if !now.Before(b.resetAt) {
				delete(l.buckets, k)
			}
		}
	}

	b, exists := l.buckets[key]
	if !exists || !now.Before(b.resetAt) {
		l.buckets[key] = &rateBucket{
			count:   1,
			resetAt: now.Add(window),
		}
		return true, 0
	}

	if b.count >= maxRequests {
		secs := int(math.Ceil(b.resetAt.Sub(now).Seconds()))
		if secs < 1 {
			secs = 1
		}
		return false, secs
	}

	b.count++
	return true, 0
}

func extractClientIP(r *http.Request) string {
	if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
		first := strings.TrimSpace(strings.Split(xff, ",")[0])
		if first != "" {
			if host, _, err := net.SplitHostPort(first); err == nil && host != "" {
				return host
			}
			return first
		}
	}
	if flyIP := strings.TrimSpace(r.Header.Get("Fly-Client-IP")); flyIP != "" {
		if host, _, err := net.SplitHostPort(flyIP); err == nil && host != "" {
			return host
		}
		return flyIP
	}
	if xri := strings.TrimSpace(r.Header.Get("X-Real-IP")); xri != "" {
		if host, _, err := net.SplitHostPort(xri); err == nil && host != "" {
			return host
		}
		return xri
	}
	host, _, err := net.SplitHostPort(strings.TrimSpace(r.RemoteAddr))
	if err == nil && host != "" {
		return host
	}
	if r.RemoteAddr != "" {
		return r.RemoteAddr
	}
	return "unknown"
}

// AuthEmailRateLimit enforces maxPerEmail within window keyed by (clientIP, normalizedEmail)
// plus a higher fallback ceiling maxPerIP keyed solely by clientIP so legitimate multi-account
// clients behind NAT/localhost are not prematurely blocked.
func AuthEmailRateLimit(
	limiter *MemoryRateLimiter,
	scope string,
	maxPerEmail int,
	maxPerIP int,
	window time.Duration,
	exceededMessage string,
) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ip := extractClientIP(r)
			if maxPerIP > 0 {
				ok, retryAfter := limiter.Allow(fmt.Sprintf("%s:ip:%s", scope, ip), maxPerIP, window)
				if !ok {
					w.Header().Set("Retry-After", fmt.Sprintf("%d", retryAfter))
					response.Error(w, http.StatusTooManyRequests, exceededMessage, "RATE_LIMIT_EXCEEDED", nil)
					return
				}
			}

			var emailNorm string
			if r.Body != nil {
				bodyBytes, err := io.ReadAll(io.LimitReader(r.Body, 64<<10))
				_ = r.Body.Close()
				r.Body = io.NopCloser(bytes.NewReader(bodyBytes))
				if err == nil && len(bodyBytes) > 0 {
					var payload struct {
						Email string `json:"email"`
					}
					if json.Unmarshal(bodyBytes, &payload) == nil {
						emailNorm = strings.ToLower(strings.TrimSpace(payload.Email))
					}
				}
			}

			if emailNorm != "" && maxPerEmail > 0 {
				ok, retryAfter := limiter.Allow(fmt.Sprintf("%s:acct:%s:%s", scope, ip, emailNorm), maxPerEmail, window)
				if !ok {
					w.Header().Set("Retry-After", fmt.Sprintf("%d", retryAfter))
					response.Error(w, http.StatusTooManyRequests, exceededMessage, "RATE_LIMIT_EXCEEDED", nil)
					return
				}
			}

			next.ServeHTTP(w, r)
		})
	}
}
