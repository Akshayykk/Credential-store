# Implementation Plan - Credential Store Web Application (Client-Side Secure Architecture)

We are building a secure web application called **Credential Store**. It runs entirely in the web browser, utilizing the native **Web Crypto API** for client-side encryption (zero-knowledge architecture) and **LocalStorage** for data persistence. This ensures complete security (passwords are encrypted before being stored and never leave the browser) and guarantees it runs out-of-the-box on any system without server installations.

## User Review Required

> [!NOTE]
> **Zero-Install Client-Side Architecture**
> Since Node.js and Python are not pre-installed on your system, we are using the browser's native **Web Crypto API** (AES-GCM for encryption, SHA-256 for integrity checks). This is the standard industry pattern for secure web vaults (like Bitwarden) and runs directly by opening the HTML file in any browser.

> [!IMPORTANT]
> **Email Notifications & Lockouts**
> Because a client-side app cannot directly connect to an SMTP server without exposing secret keys, we will implement a beautiful **Simulated Inbox UI panel** directly in the app. This panel will instantly display the automated security emails (e.g., failed login lockout warnings and edit confirmations) as they are triggered.

---

## Directory & File Structure

We will create the project inside `C:/Users/Akshay/.gemini/antigravity/scratch/credential-store/` with the following files:

```
credential-store/
├── index.html       # Semantic HTML5 layout, titles, meta tags
├── style.css        # Premium custom CSS (dark glassmorphism, animations)
├── app.js           # Main application state, event handlers, and storage sync
├── crypto.js        # Web Crypto API wrapper (AES-GCM encryption/decryption, SHA-256)
└── otp.js           # Native TOTP (Time-based One-Time Password) generation & validation
```

---

## Security Schema & Cryptography Flow

1.  **User Credentials:**
    *   `master_password_hash`: SHA-256 hash of the login password (used to verify login).
    *   `mfa_pin_hash`: SHA-256 hash of the 4-digit PIN (used to verify login step 2).
    *   `totp_secret`: A random Base32 string. A QR code image is generated/rendered so the user can scan it using Google Authenticator or Microsoft Authenticator.
2.  **Password Vault Encryption:**
    *   To encrypt vault passwords, we derive a symmetric key using the user's master password + PIN (PBKDF2 derivation).
    *   Stored items are encrypted using **AES-GCM** (authenticated encryption). We store the ciphertext, the initialization vector (IV), and a SHA-256 integrity hash of the plain-text password.
3.  **Failed Login Lockout:**
    *   Two consecutive failed logins write a lockout timestamp to LocalStorage.
    *   The app blocks login attempts for 2 minutes and fires a simulated email notification.
4.  **Integrity & Editing Alerts:**
    *   When a password is saved, we compute its SHA-256 hash and store it.
    *   On modification, the new hash is compared. If it changed, we update it and trigger the *"You have successfully edited the data"* email simulation.

---

## Verification Plan

### Manual Verification
- Register a new account.
- Scan the displayed QR code in an authenticator app.
- Attempt incorrect logins twice, verify the 2-minute lockout state, and check the simulated inbox.
- Log in successfully, input credentials, view them using the TOTP OTP, edit a credential, and verify the edit alert email.
