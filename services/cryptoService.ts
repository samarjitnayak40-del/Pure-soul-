// Web Crypto API implementation for Direct Password-Based Encryption (AES-GCM)

export const generateSalt = (): string => {
  const array = new Uint8Array(16);
  window.crypto.getRandomValues(array);
  return Array.from(array).map(b => b.toString(16).padStart(2, '0')).join('');
};

/**
 * PBKDF2: Derive a Master Key from password
 * This key is used directly for message encryption/decryption.
 */
export const deriveMasterKey = async (password: string, salt: string): Promise<CryptoKey> => {
  const enc = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );

  const saltBuffer = new Uint8Array(salt.match(/.{1,2}/g)!.map(byte => parseInt(byte, 16)));

  return window.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: saltBuffer,
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
};

// AES-GCM Encrypt
export const encryptMessage = async (text: string, key: CryptoKey): Promise<string> => {
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const enc = new TextEncoder();
  const encrypted = await window.crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(text));
  const combined = new Uint8Array(iv.length + encrypted.byteLength);
  combined.set(iv);
  combined.set(new Uint8Array(encrypted), iv.length);
  return window.btoa(String.fromCharCode(...combined));
};

// AES-GCM Decrypt
export const decryptMessage = async (ciphertext: string, key: CryptoKey): Promise<string> => {
  try {
    const bytes = new Uint8Array(window.atob(ciphertext).split("").map(c => c.charCodeAt(0)));
    const iv = bytes.slice(0, 12);
    const data = bytes.slice(12);
    const decrypted = await window.crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
    return new TextDecoder().decode(decrypted);
  } catch (e) {
    return "⚠️ Decryption error: Incorrect key or corrupted data.";
  }
};
