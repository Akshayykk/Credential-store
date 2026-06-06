# Project Walkthrough - Credential Store Web Application

We have successfully built a secure, client-side **Credential Store** web application with a glassmorphism theme, multi-factor authentication (PIN + TOTP), password change detection, and automated security alerts (lockouts and edits).

---

## File Structure

The project has been created at:
[credential-store/](file:///C:/Users/Akshay/.gemini/antigravity/scratch/credential-store/)
*   [index.html](file:///C:/Users/Akshay/.gemini/antigravity/scratch/credential-store/index.html) - Structural semantic HTML5 layout.
*   [style.css](file:///C:/Users/Akshay/.gemini/antigravity/scratch/credential-store/style.css) - Custom dark glassmorphism styling variables and transitions.
*   [crypto.js](file:///C:/Users/Akshay/.gemini/antigravity/scratch/credential-store/crypto.js) - Browser Web Crypto API interface (PBKDF2 key derivation, AES-GCM encryption, SHA-256).
*   [otp.js](file:///C:/Users/Akshay/.gemini/antigravity/scratch/credential-store/otp.js) - Local TOTP generator/verifier using native HMAC-SHA1.
*   [app.js](file:///C:/Users/Akshay/.gemini/antigravity/scratch/credential-store/app.js) - Core coordinator logic and simulated mail client.

---

## How to Run & Use the Application

Because this application relies entirely on native browser features, it requires **zero installation**.

### Option A: Open directly in a browser
1. Locate the file: `C:\Users\Akshay\.gemini\antigravity\scratch\credential-store\index.html`
2. Right-click the file and select **Open with...** -> Choose **Google Chrome**, **Microsoft Edge**, or **Firefox**.

### Option B: Run via VS Code Live Server (Recommended)
1. Open VS Code.
2. Select **File -> Open Folder...** and choose `C:\Users\Akshay\.gemini\antigravity\scratch\credential-store\`.
3. If you have the **Live Server** extension installed, click **Go Live** at the bottom-right corner of VS Code.
4. Your browser will automatically open the app at `http://127.0.0.1:5500/index.html`.

---

## Security Validation Scenarios (Step-by-Step Test Guide)

To verify all the requirements you outlined, follow these instructions:

### 1. Register a Secure Account
*   Open the app and click **Register**.
*   Enter a Gmail address, master password, and a 4-digit PIN.
*   Click **Configure Authenticator**. A QR code and manual base32 key will render.
*   Open your mobile authenticator app (Google Authenticator, Microsoft Authenticator, Duo, etc.).
*   Scan the QR code (or type in the manual key).
*   Enter the 6-digit OTP code shown in your authenticator app into the **Confirm Authenticator Code** input.
*   Click **Complete Registration**.

### 2. Standard 2-Step Login Flow
*   On the login screen, enter your registered Gmail and master password. Click **Continue**.
*   You will be prompted for your secondary **MFA PIN**. Enter your 4-digit PIN.
*   Click **Unlock Vault**.
*   A success toast notification will show: *"you have successfully logged in to credential store"* and redirect you to your dashboard.

### 3. Failed Login Lockout (2 Attempts Limit)
*   Log out of your account.
*   Try logging in with an incorrect password (or wrong PIN) twice in a row.
*   On the second failure, the card will lock, showing a **2-minute countdown timer**.
*   Check the **Security Email Simulator** on the right side of the page (or log in after the lockout ends to see the inbox): You will receive an email stating:
    > **Subject:** Security Warning: Login Attempt Blocked
    > **Body:** `your loggin is failed and try again after 2 mins`
*   Any attempt to bypass or reload will maintain the lockout state until the timer runs out.

### 4. Viewing & Modifying Data (Integrity Check)
*   Log back into the dashboard.
*   Click **Add New Data** to secure a password:
    *   Enter a service (e.g. `GitHub`), username, and password.
    *   Click **Encrypt & Save**. The password is encrypted with AES-GCM and saved in LocalStorage.
*   Click the **View** icon (eye icon) on the credential row:
    *   A modal challenge will request your Authenticator Code.
    *   Input the current 6-digit OTP from your authenticator app.
    *   Once verified, the password decrypts and is revealed for **10 seconds** before automatically masking itself again.
*   Click the **Edit** icon (pencil icon) on the credential row:
    *   Complete the TOTP challenge.
    *   Modify the password to a new value and click **Update Data**.
    *   The app detects that the SHA-256 password hash has changed. It encrypts the new password, updates the hash, and dispatches a simulated email:
        > **Subject:** Security Alert: Password Modified
        > **Body:** `you have successfully edited the data`
    *   Open the drawer item in the **Security Email Simulator** on the right to view this notification.
