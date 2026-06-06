/**
 * TOTP (Time-Based One-Time Password) implementation using Web Crypto API.
 * Follows RFC 6238 (TOTP) and RFC 4226 (HOTP).
 */

// Base32 Alphabet
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Decodes a Base32 string into a Uint8Array.
 * @param {string} base32 
 * @returns {Uint8Array}
 */
function base32ToBytes(base32) {
    const clean = base32.replace(/=+$/, '').toUpperCase().replace(/[\s-]/g, '');
    const length = clean.length;
    const bytes = new Uint8Array(Math.floor((length * 5) / 8));
    let buffer = 0;
    let bitsLeft = 0;
    let index = 0;

    for (let i = 0; i < length; i++) {
        const val = BASE32_ALPHABET.indexOf(clean[i]);
        if (val === -1) {
            throw new Error(`Invalid Base32 character: ${clean[i]}`);
        }
        buffer = (buffer << 5) | val;
        bitsLeft += 5;
        if (bitsLeft >= 8) {
            bytes[index++] = (buffer >> (bitsLeft - 8)) & 0xFF;
            bitsLeft -= 8;
        }
    }
    return bytes;
}

/**
 * Encodes a Uint8Array to a Base32 string.
 * @param {Uint8Array} bytes 
 * @returns {string}
 */
function bytesToBase32(bytes) {
    let result = '';
    let buffer = 0;
    let bitsLeft = 0;

    for (let i = 0; i < bytes.length; i++) {
        buffer = (buffer << 8) | bytes[i];
        bitsLeft += 8;
        while (bitsLeft >= 5) {
            const index = (buffer >> (bitsLeft - 5)) & 0x1F;
            result += BASE32_ALPHABET[index];
            bitsLeft -= 5;
        }
    }
    if (bitsLeft > 0) {
        const index = (buffer << (5 - bitsLeft)) & 0x1F;
        result += BASE32_ALPHABET[index];
    }
    // Pad to multiple of 8
    while (result.length % 8 !== 0) {
        result += '=';
    }
    return result;
}

/**
 * Generates a random 16-character Base32 secret (80 bits).
 * @returns {string}
 */
function generateRandomSecret() {
    const bytes = new Uint8Array(10); // 80 bits
    window.crypto.getRandomValues(bytes);
    return bytesToBase32(bytes).replace(/=/g, ''); // standard TOTP secrets usually drop padding
}

/**
 * Generates the HOTP code for a given secret bytes and counter value.
 * @param {Uint8Array} secretBytes 
 * @param {number} counter 
 * @returns {Promise<string>} 6-digit OTP string
 */
async function generateHOTP(secretBytes, counter) {
    // 1. Convert counter to 8-byte big-endian integer
    const counterBuffer = new ArrayBuffer(8);
    const view = new DataView(counterBuffer);
    // Write high 32 bits and low 32 bits (Javascript bitwise shifts are 32-bit only, so do this carefully)
    const hi = Math.floor(counter / 0x100000000);
    const lo = counter % 0x100000000;
    view.setUint32(0, hi);
    view.setUint32(4, lo);

    // 2. Import key for HMAC-SHA1
    const cryptoKey = await window.crypto.subtle.importKey(
        'raw',
        secretBytes,
        { name: 'HMAC', hash: { name: 'SHA-1' } },
        false,
        ['sign']
    );

    // 3. Compute HMAC signature
    const signature = await window.crypto.subtle.sign(
        'HMAC',
        cryptoKey,
        counterBuffer
    );
    const hash = new Uint8Array(signature);

    // 4. Dynamic truncation
    const offset = hash[hash.length - 1] & 0x0F;
    const binary = ((hash[offset] & 0x7F) << 24) |
                   ((hash[offset + 1] & 0xFF) << 16) |
                   ((hash[offset + 2] & 0xFF) << 8) |
                   (hash[offset + 3] & 0xFF);

    // 5. Compute 6-digit code
    const otp = binary % 1000000;
    return otp.toString().padStart(6, '0');
}

/**
 * Verifies if a user-supplied TOTP code is valid for the given Base32 secret.
 * Allows a clock drift window of +/- 1 time step (30 seconds).
 * @param {string} secretBase32 
 * @param {string} code 6-digit OTP code
 * @returns {Promise<boolean>}
 */
async function verifyTOTP(secretBase32, code) {
    if (!code || code.length !== 6 || isNaN(code)) {
        return false;
    }
    
    try {
        const secretBytes = base32ToBytes(secretBase32);
        const now = Math.floor(Date.now() / 1000);
        const timeStep = 30;
        const currentCounter = Math.floor(now / timeStep);

        // Check window (current, previous, next)
        for (let drift = -1; drift <= 1; drift++) {
            const calculatedCode = await generateHOTP(secretBytes, currentCounter + drift);
            if (calculatedCode === code) {
                return true;
            }
        }
        return false;
    } catch (e) {
        console.error('Error verifying TOTP:', e);
        return false;
    }
}

window.otpUtils = {
    base32ToBytes,
    bytesToBase32,
    generateRandomSecret,
    verifyTOTP
};
