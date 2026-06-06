/**
 * Cryptographic helper functions using the browser's native Web Crypto API.
 */

// Helper to convert array buffer to hex string
function bufferToHex(buffer) {
    return Array.from(new Uint8Array(buffer))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
}

// Helper to convert hex string to Uint8Array
function hexToBytes(hex) {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < hex.length; i += 2) {
        bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
    }
    return bytes;
}

/**
 * Computes the SHA-256 hash of a string.
 * @param {string} text 
 * @returns {Promise<string>} Hex-encoded hash
 */
async function sha256(text) {
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
    return bufferToHex(hashBuffer);
}

/**
 * Generates a random cryptographic salt.
 * @returns {string} Hex-encoded salt
 */
function generateSalt() {
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return bufferToHex(bytes);
}

/**
 * Derives an AES-GCM 256-bit key from a password, PIN, and salt using PBKDF2.
 * @param {string} password 
 * @param {string} pin 
 * @param {string} saltHex 
 * @returns {Promise<CryptoKey>}
 */
async function deriveKey(password, pin, saltHex) {
    const encoder = new TextEncoder();
    // Combine password and PIN for stronger key material
    const keyMaterialData = encoder.encode(password + '::' + pin);
    const saltBytes = hexToBytes(saltHex);

    // Import the raw key material
    const baseKey = await window.crypto.subtle.importKey(
        'raw',
        keyMaterialData,
        'PBKDF2',
        false,
        ['deriveKey']
    );

    // Derive the AES-GCM key
    return await window.crypto.subtle.deriveKey(
        {
            name: 'PBKDF2',
            salt: saltBytes,
            iterations: 100000,
            hash: 'SHA-256'
        },
        baseKey,
        {
            name: 'AES-GCM',
            length: 256
        },
        false, // Key cannot be extracted from browser memory
        ['encrypt', 'decrypt']
    );
}

/**
 * Encrypts plain text using an AES-GCM key.
 * @param {string} plainText 
 * @param {CryptoKey} key 
 * @returns {Promise<{ciphertext: string, iv: string}>} Hex-encoded ciphertext and IV
 */
async function encryptData(plainText, key) {
    const encoder = new TextEncoder();
    const data = encoder.encode(plainText);

    // Generate a random 12-byte initialization vector (IV)
    const iv = new Uint8Array(12);
    window.crypto.getRandomValues(iv);

    // Encrypt the data
    const encryptedBuffer = await window.crypto.subtle.encrypt(
        {
            name: 'AES-GCM',
            iv: iv
        },
        key,
        data
    );

    return {
        ciphertext: bufferToHex(encryptedBuffer),
        iv: bufferToHex(iv)
    };
}

/**
 * Decrypts hex-encoded AES-GCM ciphertext.
 * @param {string} ciphertextHex 
 * @param {string} ivHex 
 * @param {CryptoKey} key 
 * @returns {Promise<string>} Plain-text decrypted string
 */
async function decryptData(ciphertextHex, ivHex, key) {
    const ciphertextBytes = hexToBytes(ciphertextHex);
    const ivBytes = hexToBytes(ivHex);

    try {
        const decryptedBuffer = await window.crypto.subtle.decrypt(
            {
                name: 'AES-GCM',
                iv: ivBytes
            },
            key,
            ciphertextBytes
        );

        const decoder = new TextDecoder();
        return decoder.decode(decryptedBuffer);
    } catch (e) {
        throw new Error('Decryption failed. Invalid key or corrupted data.');
    }
}

window.cryptoUtils = {
    bufferToHex,
    hexToBytes,
    sha256,
    generateSalt,
    deriveKey,
    encryptData,
    decryptData
};
