# Credential Store - Secure Zero-Knowledge Vault

A secure, client-side password manager built entirely in HTML, CSS, and vanilla JavaScript. This app uses advanced encryption standards directly in the browser to ensure maximum privacy and security, meaning your data never leaves your device.

## Key Features

1. **Two-Step Authentication**: Sign in using your email and master password, followed by a mandatory 4-digit PIN for multi-factor security.
2. **Authenticator App Integration (TOTP)**: View your stored credentials only after verifying with a 6-digit Time-Based One-Time Password (TOTP) from apps like Google Authenticator or Microsoft Authenticator.
3. **Account Lockout System**: Protects against brute-force attacks. Two consecutive failed login attempts lock the account for 2 minutes and trigger a security alert.
4. **Password Integrity Verification**: Detects if a password has been modified and automatically triggers an email notification to alert the user.
5. **Real-time Security Email Simulator**: A built-in mail console on the side of the page to review security alerts dispatched by the app in real-time.
6. **Zero-Knowledge local storage**: All data is encrypted locally before being stored in the browser's `localStorage`. No server-side storage means no data leaks.

---

## Technical Security Architecture

To ensure your passwords remain safe, the project uses enterprise-grade cryptography available natively in modern web browsers:

* **Key Derivation (PBKDF2)**: Instead of using your password directly, the app combines your Master Password, 4-digit PIN, and a unique salt to stretch the key 100,000 times using PBKDF2 with SHA-256. This prevents brute-force decryption.
* **Vault Encryption (AES-GCM 256-bit)**: Stored credentials are encrypted using Advanced Encryption Standard (AES) in Galois/Counter Mode. This not only encrypts the data but also guarantees it hasn't been tampered with.
* **One-Way Hashing (SHA-256)**: Used to securely store password and PIN signatures for login verification without storing the actual raw password or PIN.

---

## File Structure & Organization

* **`index.html`**: Contains the visual structure of the app, supporting smooth transitions between login, register, lockout, and vault views.
* **`style.css`**: Implements a dark mode "glassmorphism" interface, styled using custom HSL colors and CSS variables for a premium look and feel.
* **`crypto.js`**: Contains the cryptographic functions responsible for key generation, encryption, decryption, and hashing.
* **`otp.js`**: Decodes base32 secret keys and calculates current 6-digit verification codes using the RFC 6238 TOTP standard.
* **`app.js`**: The controller file that coordinates the user interface, connects to the local database, and triggers security processes.

---

## How to Get Started

### 1. Launch the Application
Simply double-click the `index.html` file in the project folder to open it in any web browser.

### 2. Standard Test Flow
1. **Register:** Go to the Register tab. Enter an email, choose a strong master password, and set a 4-digit PIN. Click *Configure Authenticator*, scan the QR code using an authenticator app on your phone, and enter the verification code to register.
2. **Login:** Log in with your password, then enter your 4-digit PIN.
3. **Save a Password:** Click *Add New Data* on the dashboard. Add a service (e.g. GitHub) and its login details.
4. **View a Password:** Click the *View* (eye) icon on your saved credential. Enter the 6-digit code currently showing on your mobile authenticator app.
5. **Edit a Password:** Click the *Edit* (pencil) icon on a credential, verify your identity with the authenticator, and update the password. Check the *Security Email Simulator* on the right of the screen for the modification alert email.
