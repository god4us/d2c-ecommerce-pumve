package mailer

import (
	"fmt"
	"log"
	"net/smtp"
	"strings"
)

type Client struct {
	Host string
	Port string
	User string
	Pass string
	From string
}

func NewClient(host, port, user, pass, from string) *Client {
	if strings.TrimSpace(port) == "" {
		port = "2525"
	}
	if strings.TrimSpace(from) == "" {
		from = "PUMVE Official <no-reply@pumve.id>"
	}
	return &Client{
		Host: strings.TrimSpace(host),
		Port: strings.TrimSpace(port),
		User: strings.TrimSpace(user),
		Pass: strings.TrimSpace(pass),
		From: strings.TrimSpace(from),
	}
}

func (c *Client) IsMockMode() bool {
	return c.Host == "" ||
		c.User == "" ||
		c.User == "replace-me" ||
		c.Pass == "" ||
		c.Pass == "replace-me"
}

func (c *Client) SendOrderPaidEmailAsync(toEmail, customerName, orderCode string, totalAmount int64) {
	go func() {
		if err := c.SendOrderPaidEmail(toEmail, customerName, orderCode, totalAmount); err != nil {
			log.Printf("[mailer] non-blocking warning failed to send paid email for %s: %v", orderCode, err)
		}
	}()
}

func (c *Client) SendOrderPaidEmail(toEmail, customerName, orderCode string, totalAmount int64) error {
	if strings.TrimSpace(toEmail) == "" {
		return nil
	}
	if c.IsMockMode() {
		log.Printf("[mailer:dev-fallback] Order %s PAID — email konfirmasi disimulasikan ke %s (%s), total Rp %d",
			orderCode, toEmail, customerName, totalAmount)
		return nil
	}

	subject := fmt.Sprintf("Konfirmasi Pembayaran Lunas — Pesanan #%s | PUMVE", orderCode)
	body := fmt.Sprintf(
		"Halo %s,\r\n\r\nPembayaran untuk pesanan #%s sebesar Rp %d telah kami terima dan terverifikasi lunas.\r\nTim studio PUMVE akan segera memproses pengemasan pesanan Anda.\r\n\r\nTerima kasih,\r\nPUMVE Official Studio",
		customerName, orderCode, totalAmount,
	)

	msg := []byte(fmt.Sprintf(
		"From: %s\r\nTo: %s\r\nSubject: %s\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n%s",
		c.From, toEmail, subject, body,
	))

	addr := fmt.Sprintf("%s:%s", c.Host, c.Port)
	auth := smtp.PlainAuth("", c.User, c.Pass, c.Host)
	return smtp.SendMail(addr, auth, c.From, []string{toEmail}, msg)
}

func (c *Client) SendPasswordResetEmailAsync(toEmail, fullName, resetURL string) {
	go func() {
		if err := c.SendPasswordResetEmail(toEmail, fullName, resetURL); err != nil {
			log.Printf("[mailer] non-blocking warning failed to send reset email to %s: %v", toEmail, err)
		}
	}()
}

func (c *Client) SendPasswordResetEmail(toEmail, fullName, resetURL string) error {
	if strings.TrimSpace(toEmail) == "" {
		return nil
	}
	if c.IsMockMode() {
		log.Printf("[mailer:dev-fallback] Reset kata sandi untuk %s (%s): %s", toEmail, fullName, resetURL)
		return nil
	}

	subject := "Atur Ulang Kata Sandi Akun PUMVE"
	body := fmt.Sprintf(
		"Halo %s,\r\n\r\nKami menerima permintaan untuk mengatur ulang kata sandi akun PUMVE Anda.\r\nSilakan buka tautan berikut (berlaku 30 menit):\r\n%s\r\n\r\nJika Anda tidak merasa meminta perubahan ini, abaikan email ini.\r\n\r\nSalam,\r\nPUMVE Official Studio",
		fullName, resetURL,
	)

	msg := []byte(fmt.Sprintf(
		"From: %s\r\nTo: %s\r\nSubject: %s\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n%s",
		c.From, toEmail, subject, body,
	))

	addr := fmt.Sprintf("%s:%s", c.Host, c.Port)
	auth := smtp.PlainAuth("", c.User, c.Pass, c.Host)
	return smtp.SendMail(addr, auth, c.From, []string{toEmail}, msg)
}
