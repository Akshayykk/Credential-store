const crypto = window.cryptoUtils;
const otp = window.otpUtils;

// ==========================================================================
// APPLICATION STATE
// ==========================================================================
const state = {
    // Persistent Lists (backed by LocalStorage)
    users: JSON.parse(localStorage.getItem('credential_store_users') || '[]'),
    credentials: JSON.parse(localStorage.getItem('credential_store_credentials') || '[]'),
    emails: JSON.parse(localStorage.getItem('credential_store_simulated_emails') || '[]'),
    
    // Lockout & Attempts State
    failedAttempts: JSON.parse(localStorage.getItem('credential_store_failed_attempts') || '{}'),
    lockouts: JSON.parse(localStorage.getItem('credential_store_lockouts') || '{}'),

    // Session Memory (NEVER persisted to LocalStorage for security!)
    currentEmail: null,
    currentSessionKey: null, // derived CryptoKey held in RAM
    tempLoginEmail: null,
    tempLoginPassword: null,
    
    // Active UI Contexts
    activeChallenge: null, // { type: 'view'|'edit'|'delete', credentialId }
    lockoutTimerInterval: null,
    activeRegistrationSecret: null
};

// ==========================================================================
// UI HELPER: TOAST NOTIFICATIONS
// ==========================================================================
function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let iconClass = 'fa-circle-info';
    if (type === 'success') iconClass = 'fa-circle-check';
    if (type === 'danger') iconClass = 'fa-triangle-exclamation';
    if (type === 'warning') iconClass = 'fa-bell';

    toast.innerHTML = `
        <i class="fa-solid ${iconClass} toast-icon"></i>
        <div class="toast-message">${message}</div>
    `;

    container.appendChild(toast);
    
    // Force reflow and show
    setTimeout(() => toast.classList.add('show'), 10);
    
    // Auto-remove
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 400);
    }, 4000);
}

// ==========================================================================
// EMAIL SIMULATOR DISPATCHER
// ==========================================================================
function sendSimulatedEmail(to, subject, body) {
    const newEmail = {
        id: Date.now() + Math.random().toString(36).substr(2, 5),
        to: to,
        subject: subject,
        body: body,
        timestamp: new Date().toISOString(),
        read: false
    };
    
    state.emails.unshift(newEmail);
    localStorage.setItem('credential_store_simulated_emails', JSON.stringify(state.emails));
    
    renderEmailsList();
    showToast(`New security alert email sent to ${to}`, 'warning');
}

function renderEmailsList() {
    const inbox = document.getElementById('email-inbox');
    const badge = document.getElementById('email-badge');
    
    // Filter emails belonging to either the current logged in user or general/lockout emails
    const activeEmails = state.emails.filter(e => 
        !state.currentEmail || e.to === state.currentEmail || e.subject.includes("Blocked")
    );

    const unreadCount = activeEmails.filter(e => !e.read).length;
    badge.textContent = unreadCount;
    if (unreadCount > 0) {
        badge.classList.remove('hidden');
    } else {
        badge.classList.add('hidden');
    }

    if (activeEmails.length === 0) {
        inbox.innerHTML = `
            <div class="empty-inbox">
                <i class="fa-solid fa-envelope-open"></i>
                <p>Simulated inbox is clean. No notifications sent yet.</p>
            </div>
        `;
        return;
    }

    inbox.innerHTML = activeEmails.map(email => `
        <div class="email-item ${email.read ? '' : 'unread'}" data-id="${email.id}">
            <div class="email-item-header">
                <span class="email-sender">security-alerts@credentialstore.local</span>
                <span class="email-time">${new Date(email.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
            </div>
            <div class="email-subject">${escapeHTML(email.subject)}</div>
            <div class="email-preview">${escapeHTML(email.body)}</div>
        </div>
    `).join('');

    // Attach click listeners
    inbox.querySelectorAll('.email-item').forEach(item => {
        item.addEventListener('click', () => {
            const emailId = item.getAttribute('data-id');
            openEmailDetail(emailId);
        });
    });
}

function openEmailDetail(emailId) {
    const emailIndex = state.emails.findIndex(e => e.id === emailId);
    if (emailIndex === -1) return;

    state.emails[emailIndex].read = true;
    localStorage.setItem('credential_store_simulated_emails', JSON.stringify(state.emails));
    renderEmailsList();

    const email = state.emails[emailIndex];
    document.getElementById('email-detail-to').textContent = email.to;
    document.getElementById('email-detail-subject').textContent = email.subject;
    document.getElementById('email-detail-date').textContent = new Date(email.timestamp).toLocaleString();
    document.getElementById('email-detail-body').textContent = email.body;

    openModal('email-detail-modal');
}

// Helper to escape HTML characters
function escapeHTML(str) {
    return str.replace(/[&<>'"]/g, 
        tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
    );
}

// ==========================================================================
// VIEW MANAGER
// ==========================================================================
function showView(viewId) {
    // Hide all forms in auth section
    document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active-view'));
    
    // Toggle main sections
    if (viewId === 'dashboard') {
        document.getElementById('auth-section').classList.add('hidden');
        document.getElementById('dashboard-section').classList.remove('hidden');
        renderCredentialsTable();
        renderEmailsList();
    } else {
        document.getElementById('auth-section').classList.remove('hidden');
        document.getElementById('dashboard-section').classList.add('hidden');
        
        // Show specific auth form
        const targetForm = document.getElementById(viewId + '-form') || document.getElementById(viewId);
        if (targetForm) {
            targetForm.classList.add('active-view');
        }
    }
}

// ==========================================================================
// MODAL MANAGEMENT
// ==========================================================================
function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.remove('hidden');
        // Autofocus first input inside modal
        const firstInput = modal.querySelector('input');
        if (firstInput) setTimeout(() => firstInput.focus(), 100);
    }
}

function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.add('hidden');
        // Clear all inputs in modal forms
        const form = modal.querySelector('form');
        if (form) form.reset();
    }
}

// ==========================================================================
// LOCKOUT RUNTIME COUNTDOWN
// ==========================================================================
function startLockoutTimer(email, lockoutTime) {
    if (state.lockoutTimerInterval) clearInterval(state.lockoutTimerInterval);
    
    showView('lockout');
    const timerDisplay = document.getElementById('lockout-timer');

    const updateTimer = () => {
        const remaining = lockoutTime - Date.now();
        if (remaining <= 0) {
            clearInterval(state.lockoutTimerInterval);
            // Lockout expired, clear entry
            delete state.lockouts[email];
            localStorage.setItem('credential_store_lockouts', JSON.stringify(state.lockouts));
            showToast('Lockout period ended. You can now try logging in.', 'success');
            showView('login-step1');
        } else {
            const minutes = Math.floor(remaining / 60000);
            const seconds = Math.floor((remaining % 60000) / 1000);
            timerDisplay.textContent = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
        }
    };

    updateTimer();
    state.lockoutTimerInterval = setInterval(updateTimer, 1000);
}

function checkLockout(email) {
    const lockoutTime = state.lockouts[email];
    if (lockoutTime && lockoutTime > Date.now()) {
        startLockoutTimer(email, lockoutTime);
        return true;
    }
    return false;
}

// ==========================================================================
// REGISTRATION FLOW CONTROL
// ==========================================================================
async function handleRegistrationStepNext() {
    const email = document.getElementById('register-email').value.trim();
    const password = document.getElementById('register-password').value;
    const pin = document.getElementById('register-pin').value;

    if (!email || !password || !pin) {
        showToast('Please fill in all registration fields.', 'danger');
        return;
    }

    if (password.length < 8) {
        showToast('Master password must be at least 8 characters long.', 'danger');
        return;
    }

    if (pin.length !== 4 || isNaN(pin)) {
        showToast('PIN must be exactly 4 digits.', 'danger');
        return;
    }

    // Check duplicate
    const existing = state.users.find(u => u.email.toLowerCase() === email.toLowerCase());
    if (existing) {
        showToast('This email is already registered.', 'danger');
        return;
    }

    // Phase 1 OK: setup TOTP Secret
    const secret = otp.generateRandomSecret();
    state.activeRegistrationSecret = secret;

    // Build TOTP provision URI (Google / Microsoft Authenticator standard)
    const label = `CredentialStore:${email}`;
    const uri = `otpauth://totp/${encodeURIComponent(label)}?secret=${secret}&issuer=CredentialStore`;
    
    // Display secret key text
    document.getElementById('totp-secret-text').textContent = secret;

    // Load QR Code using public API (qrserver) or display manual instructions
    const qrImg = document.getElementById('totp-qr');
    const qrFallbackLoader = document.getElementById('qr-fallback-loader');
    
    qrImg.classList.add('hidden');
    qrFallbackLoader.classList.remove('hidden');

    qrImg.onload = () => {
        qrFallbackLoader.classList.add('hidden');
        qrImg.classList.remove('hidden');
    };

    qrImg.onerror = () => {
        qrFallbackLoader.innerHTML = `<span class="text-danger">Failed to load QR code. Use manual key above.</span>`;
    };

    qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(uri)}`;

    // Toggle fields
    document.getElementById('totp-setup-area').classList.remove('hidden');
    document.getElementById('btn-register-next').classList.add('hidden');
    document.getElementById('btn-register-submit').classList.remove('hidden');

    showToast('Authenticator secret generated. Please link your app.', 'warning');
}

async function handleRegistrationSubmit(e) {
    e.preventDefault();
    const email = document.getElementById('register-email').value.trim();
    const password = document.getElementById('register-password').value;
    const pin = document.getElementById('register-pin').value;
    const otpCode = document.getElementById('register-otp-verify').value.replace(/\s/g, '');

    if (!otpCode || otpCode.length !== 6) {
        showToast('Please enter the 6-digit code from your authenticator app.', 'danger');
        return;
    }

    // Validate OTP Code to prove registration link is correct
    const isValid = await otp.verifyTOTP(state.activeRegistrationSecret, otpCode);
    if (!isValid) {
        showToast('Invalid authenticator verification code. Check sync and try again.', 'danger');
        return;
    }

    // Perform hashing on credential boundaries
    const passwordHash = await crypto.sha256(password);
    const pinHash = await crypto.sha256(pin);
    const salt = crypto.generateSalt();

    // Secure database insert
    const newUser = {
        email: email,
        password_hash: passwordHash,
        mfa_pin_hash: pinHash,
        totp_secret: state.activeRegistrationSecret,
        salt: salt
    };

    state.users.push(newUser);
    localStorage.setItem('credential_store_users', JSON.stringify(state.users));

    showToast('Account registered successfully! You can now log in.', 'success');
    
    // Reset forms
    document.getElementById('register-form').reset();
    document.getElementById('totp-setup-area').classList.add('hidden');
    document.getElementById('btn-register-submit').classList.add('hidden');
    document.getElementById('btn-register-next').classList.remove('hidden');
    
    state.activeRegistrationSecret = null;
    showView('login-step1');
}

// ==========================================================================
// LOGIN STAGES AND LOCKOUT DISPATCH
// ==========================================================================
async function handleLoginStep1(e) {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;

    // Check lockout first
    if (checkLockout(email)) return;

    const user = state.users.find(u => u.email.toLowerCase() === email.toLowerCase());
    
    // Delay slightly to prevent timing side-channel attacks
    await new Promise(r => setTimeout(r, 200));

    if (!user) {
        // Handle failed login attempt for non-existent user to prevent user enumeration
        handleFailedLogin(email);
        return;
    }

    const inputPasswordHash = await crypto.sha256(password);
    if (inputPasswordHash === user.password_hash) {
        // Password OK, move to PIN authentication
        state.tempLoginEmail = email;
        state.tempLoginPassword = password;
        
        // Clear pin field and transit
        document.getElementById('login-pin').value = '';
        showView('login-step2');
        setTimeout(() => document.getElementById('login-pin').focus(), 150);
    } else {
        handleFailedLogin(email);
    }
}

async function handleLoginStep2(e) {
    e.preventDefault();
    const email = state.tempLoginEmail;
    const password = state.tempLoginPassword;
    const pin = document.getElementById('login-pin').value;

    if (!email || !password) {
        showToast('Login session timed out. Please restart.', 'danger');
        showView('login-step1');
        return;
    }

    if (pin.length !== 4 || isNaN(pin)) {
        showToast('PIN must be exactly 4 digits.', 'danger');
        return;
    }

    const user = state.users.find(u => u.email.toLowerCase() === email.toLowerCase());
    const inputPinHash = await crypto.sha256(pin);

    if (user && inputPinHash === user.mfa_pin_hash) {
        // SUCCESSFUL LOGIN
        try {
            // 1. Derive security key in memory
            state.currentSessionKey = await crypto.deriveKey(password, pin, user.salt);
            state.currentEmail = email;
            
            // 2. Clear temp login details
            state.tempLoginEmail = null;
            state.tempLoginPassword = null;
            
            // 3. Clear failed login count
            delete state.failedAttempts[email];
            localStorage.setItem('credential_store_failed_attempts', JSON.stringify(state.failedAttempts));

            // 4. Alert user & show dashboard
            showToast('you have successfully logged in to credential store', 'success');
            
            document.getElementById('user-display').innerHTML = `<i class="fa-solid fa-circle-user"></i> ${email}`;
            showView('dashboard');
        } catch (err) {
            console.error(err);
            showToast('Security verification failed during decryption initialization.', 'danger');
        }
    } else {
        handleFailedLogin(email);
    }
}

function handleFailedLogin(email) {
    if (!state.failedAttempts[email]) {
        state.failedAttempts[email] = 0;
    }

    state.failedAttempts[email]++;
    localStorage.setItem('credential_store_failed_attempts', JSON.stringify(state.failedAttempts));

    if (state.failedAttempts[email] >= 2) {
        // Trigger 2-minute lockout
        const lockoutTime = Date.now() + 2 * 60 * 1000;
        state.lockouts[email] = lockoutTime;
        localStorage.setItem('credential_store_lockouts', JSON.stringify(state.lockouts));

        // Reset failures
        state.failedAttempts[email] = 0;
        localStorage.setItem('credential_store_failed_attempts', JSON.stringify(state.failedAttempts));

        // Dispatch simulated security email
        sendSimulatedEmail(
            email, 
            'Security Warning: Login Attempt Blocked', 
            `your loggin is failed and try again after 2 mins`
        );

        // Show lockout screen
        startLockoutTimer(email, lockoutTime);
    } else {
        // First failure
        showToast('Invalid credentials. 1 attempt remaining before account lockout.', 'danger');
        
        // If they failed at step 2, send them back to step 1
        showView('login-step1');
        state.tempLoginEmail = null;
        state.tempLoginPassword = null;
    }
}

// ==========================================================================
// VAULT OPERATIONS: ADD, VIEW, EDIT
// ==========================================================================
async function handleAddCredentialSubmit(e) {
    e.preventDefault();
    const service = document.getElementById('add-service').value.trim();
    const username = document.getElementById('add-username').value.trim();
    const password = document.getElementById('add-password').value;

    if (!service || !username || !password) {
        showToast('Please fill in all fields.', 'danger');
        return;
    }

    try {
        // 1. Encrypt password using current session derived key
        const encData = await crypto.encryptData(password, state.currentSessionKey);
        
        // 2. Generate SHA-256 integrity check hash of original password
        const originalHash = await crypto.sha256(password);

        // 3. Create entry
        const credential = {
            id: Date.now() + Math.random().toString(36).substr(2, 5),
            user_email: state.currentEmail,
            service_name: service,
            username: username,
            encrypted_password: encData.ciphertext,
            iv: encData.iv,
            password_hash: originalHash
        };

        state.credentials.push(credential);
        localStorage.setItem('credential_store_credentials', JSON.stringify(state.credentials));

        showToast('Data secured and stored successfully!', 'success');
        closeModal('add-modal');
        renderCredentialsTable();
    } catch (err) {
        console.error(err);
        showToast('Error encrypting credential.', 'danger');
    }
}

function challengeOTP(type, credentialId) {
    state.activeChallenge = { type, credentialId };
    document.getElementById('otp-input').value = '';
    openModal('otp-modal');
}

async function handleOTPVerifySubmit(e) {
    e.preventDefault();
    const otpCode = document.getElementById('otp-input').value.replace(/\s/g, '');

    if (!otpCode || otpCode.length !== 6) {
        showToast('Please enter the 6-digit verification code.', 'danger');
        return;
    }

    const user = state.users.find(u => u.email.toLowerCase() === state.currentEmail.toLowerCase());
    if (!user) return;

    // Verify TOTP from Google / Microsoft Authenticator
    const isValid = await otp.verifyTOTP(user.totp_secret, otpCode);
    if (!isValid) {
        showToast('Invalid authenticator verification code.', 'danger');
        return;
    }

    // Access granted! Perform challenge logic
    const { type, credentialId } = state.activeChallenge;
    closeModal('otp-modal');
    state.activeChallenge = null;

    if (type === 'view') {
        performDecryptView(credentialId);
    } else if (type === 'edit') {
        performEditFormOpen(credentialId);
    } else if (type === 'delete') {
        performDeleteCredential(credentialId);
    }
}

async function performDecryptView(credentialId) {
    const cred = state.credentials.find(c => c.id === credentialId);
    if (!cred) return;

    try {
        const decryptedPassword = await crypto.decryptData(cred.encrypted_password, cred.iv, state.currentSessionKey);
        
        // Render decrypted password directly into row cell
        const row = document.querySelector(`tr[data-id="${credentialId}"]`);
        if (row) {
            const passwordCell = row.querySelector('.password-td');
            passwordCell.innerHTML = `
                <code class="text-primary">${escapeHTML(decryptedPassword)}</code>
                <span class="view-countdown small-text text-muted" style="margin-left:8px;">(Auto-hides in 10s)</span>
            `;

            // Swap view button to lock/hide icon
            const actionCell = row.querySelector('.action-buttons');
            const viewBtn = actionCell.querySelector('.btn-view-cred');
            viewBtn.innerHTML = '<i class="fa-solid fa-eye-slash"></i>';
            viewBtn.title = 'Hide Password';
            viewBtn.classList.add('active-viewing');

            // Set auto-hide timeout
            if (row.autoHideTimeout) clearTimeout(row.autoHideTimeout);
            row.autoHideTimeout = setTimeout(() => {
                hidePasswordRow(credentialId);
            }, 10000);
        }
        showToast('Password decrypted and displayed.', 'success');
    } catch (err) {
        console.error(err);
        showToast('Decryption failed. Vault key invalid or corrupted.', 'danger');
    }
}

function hidePasswordRow(credentialId) {
    const row = document.querySelector(`tr[data-id="${credentialId}"]`);
    if (row) {
        if (row.autoHideTimeout) clearTimeout(row.autoHideTimeout);
        
        const passwordCell = row.querySelector('.password-td');
        passwordCell.innerHTML = `<code>••••••••</code>`;

        const viewBtn = row.querySelector('.btn-view-cred');
        if (viewBtn) {
            viewBtn.innerHTML = '<i class="fa-solid fa-eye"></i>';
            viewBtn.title = 'View Password';
            viewBtn.classList.remove('active-viewing');
        }
    }
}

async function performEditFormOpen(credentialId) {
    const cred = state.credentials.find(c => c.id === credentialId);
    if (!cred) return;

    try {
        const decryptedPassword = await crypto.decryptData(cred.encrypted_password, cred.iv, state.currentSessionKey);
        
        document.getElementById('edit-id').value = cred.id;
        document.getElementById('edit-service').value = cred.service_name;
        document.getElementById('edit-username').value = cred.username;
        document.getElementById('edit-password').value = decryptedPassword;

        openModal('edit-modal');
    } catch (err) {
        console.error(err);
        showToast('Failed to decrypt data for editing.', 'danger');
    }
}

async function handleEditCredentialSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('edit-id').value;
    const service = document.getElementById('edit-service').value.trim();
    const username = document.getElementById('edit-username').value.trim();
    const password = document.getElementById('edit-password').value;

    const credIndex = state.credentials.findIndex(c => c.id === id);
    if (credIndex === -1) return;

    const originalCred = state.credentials[credIndex];

    try {
        // 1. Calculate the SHA-256 hash of the modified password
        const newPasswordHash = await crypto.sha256(password);
        
        // Check if password has actually changed (integrity check)
        const passwordChanged = originalCred.password_hash !== newPasswordHash;

        // 2. Perform updates
        if (passwordChanged) {
            // Re-encrypt updated password with new IV
            const encData = await crypto.encryptData(password, state.currentSessionKey);
            originalCred.encrypted_password = encData.ciphertext;
            originalCred.iv = encData.iv;
            originalCred.password_hash = newPasswordHash;

            // Dispatch integrity change warning email
            sendSimulatedEmail(
                state.currentEmail,
                'Security Alert: Password Modified',
                `you have successfully edited the data`
            );
        }

        originalCred.service_name = service;
        originalCred.username = username;

        localStorage.setItem('credential_store_credentials', JSON.stringify(state.credentials));

        showToast(
            passwordChanged 
                ? 'Credential updated! Security alert email dispatched.' 
                : 'Credential details updated.', 
            'success'
        );
        
        closeModal('edit-modal');
        renderCredentialsTable();
    } catch (err) {
        console.error(err);
        showToast('Error securing edited credential.', 'danger');
    }
}

function performDeleteCredential(credentialId) {
    const credIndex = state.credentials.findIndex(c => c.id === credentialId);
    if (credIndex === -1) return;

    const serviceName = state.credentials[credIndex].service_name;
    state.credentials.splice(credIndex, 1);
    localStorage.setItem('credential_store_credentials', JSON.stringify(state.credentials));

    showToast(`Removed data for ${serviceName}`, 'info');
    renderCredentialsTable();
}

// ==========================================================================
// RENDER DATA LISTS
// ==========================================================================
function renderCredentialsTable() {
    const tbody = document.getElementById('credentials-list');
    const searchVal = document.getElementById('vault-search').value.toLowerCase();

    // Filter by current user AND search string
    const filtered = state.credentials.filter(c => 
        c.user_email === state.currentEmail &&
        (c.service_name.toLowerCase().includes(searchVal) || 
         c.username.toLowerCase().includes(searchVal))
    );

    if (filtered.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="4" class="empty-state">
                    <i class="fa-solid fa-circle-question"></i>
                    <p>${searchVal ? 'No credentials match your search.' : 'No credentials stored yet. Click "Add New Data" to get started.'}</p>
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtered.map(cred => `
        <tr data-id="${cred.id}">
            <td class="service-cell"><i class="fa-solid fa-globe text-muted" style="margin-right:8px;"></i> ${escapeHTML(cred.service_name)}</td>
            <td>${escapeHTML(cred.username)}</td>
            <td class="password-td"><code>••••••••</code></td>
            <td>
                <div class="action-buttons">
                    <button class="btn-icon btn-view-cred" title="View Password"><i class="fa-solid fa-eye"></i></button>
                    <button class="btn-icon btn-edit-cred" title="Edit Credential"><i class="fa-solid fa-pen-to-square"></i></button>
                    <button class="btn-icon btn-delete-cred" title="Delete Entry"><i class="fa-solid fa-trash-can"></i></button>
                </div>
            </td>
        </tr>
    `).join('');

    // Attach actions
    tbody.querySelectorAll('tr').forEach(row => {
        const id = row.getAttribute('data-id');
        
        row.querySelector('.btn-view-cred').addEventListener('click', (e) => {
            const btn = e.currentTarget;
            if (btn.classList.contains('active-viewing')) {
                hidePasswordRow(id);
            } else {
                challengeOTP('view', id);
            }
        });

        row.querySelector('.btn-edit-cred').addEventListener('click', () => {
            challengeOTP('edit', id);
        });

        row.querySelector('.btn-delete-cred').addEventListener('click', () => {
            if (confirm('Are you sure you want to delete this credential? This action is permanent.')) {
                challengeOTP('delete', id);
            }
        });
    });
}

// ==========================================================================
// BOOTSTRAP EVENT LISTENERS & ROUTING
// ==========================================================================
function initApp() {
    // 1. Navigation routing switches
    document.getElementById('switch-to-register').addEventListener('click', (e) => {
        e.preventDefault();
        showView('register');
    });

    document.getElementById('switch-to-login').addEventListener('click', (e) => {
        e.preventDefault();
        showView('login-step1');
    });

    document.getElementById('btn-back-to-step1').addEventListener('click', () => {
        state.tempLoginEmail = null;
        state.tempLoginPassword = null;
        showView('login-step1');
    });

    // 2. Auth Submissions
    document.getElementById('btn-register-next').addEventListener('click', handleRegistrationStepNext);
    document.getElementById('register-form').addEventListener('submit', handleRegistrationSubmit);
    document.getElementById('login-step1-form').addEventListener('submit', handleLoginStep1);
    document.getElementById('login-step2-form').addEventListener('submit', handleLoginStep2);

    // 3. Logout
    document.getElementById('btn-logout').addEventListener('click', () => {
        state.currentEmail = null;
        state.currentSessionKey = null;
        showToast('you have successfully logged out', 'info');
        showView('login-step1');
    });

    // 4. Modal Triggers
    document.getElementById('btn-open-add-modal').addEventListener('click', () => openModal('add-modal'));
    
    document.querySelectorAll('.close-modal-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const modalId = e.currentTarget.getAttribute('data-modal');
            closeModal(modalId);
        });
    });

    // 5. Vault Forms
    document.getElementById('add-credential-form').addEventListener('submit', handleAddCredentialSubmit);
    document.getElementById('otp-verification-form').addEventListener('submit', handleOTPVerifySubmit);
    document.getElementById('edit-credential-form').addEventListener('submit', handleEditCredentialSubmit);

    // 6. Search filtering
    document.getElementById('vault-search').addEventListener('input', renderCredentialsTable);

    // 7. General Password Toggles (Show/Hide in inputs)
    document.querySelectorAll('.toggle-password-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const targetId = e.currentTarget.getAttribute('data-target');
            const input = document.getElementById(targetId);
            const icon = e.currentTarget.querySelector('i');
            
            if (input.type === 'password') {
                input.type = 'text';
                icon.className = 'fa-solid fa-eye-slash';
            } else {
                input.type = 'password';
                icon.className = 'fa-solid fa-eye';
            }
        });
    });

    // 8. Copy TOTP Secret Button
    document.getElementById('btn-copy-secret').addEventListener('click', () => {
        const txt = document.getElementById('totp-secret-text').textContent;
        navigator.clipboard.writeText(txt).then(() => {
            showToast('Secret key copied to clipboard!', 'success');
        });
    });

    // 9. Startup check
    showView('login-step1');
}

// Start app once DOM loads
window.addEventListener('DOMContentLoaded', initApp);
