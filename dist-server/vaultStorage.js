"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.safeVaultPath = safeVaultPath;
exports.vaultStateDir = vaultStateDir;
exports.withVaultWrite = withVaultWrite;
exports.writeVaultFile = writeVaultFile;
const fs_extra_1 = __importDefault(require("fs-extra"));
const path_1 = __importDefault(require("path"));
const node_crypto_1 = require("node:crypto");
// Vaults are deliberately flat: no directories, traversal, or symlink aliases.
function safeVaultPath(vault, filename) {
    if (typeof filename !== 'string' || !filename.trim() || /[\\/\0:]/.test(filename) ||
        filename.startsWith('.') || filename.startsWith('-')) {
        throw new Error('Invalid vault filename');
    }
    const name = filename.endsWith('.md') ? filename : filename + '.md';
    const target = path_1.default.resolve(vault, name);
    try {
        const stat = fs_extra_1.default.lstatSync(target);
        if (!stat.isFile() || stat.isSymbolicLink())
            throw new Error('Invalid vault filename');
    }
    catch (err) {
        if (err.code !== 'ENOENT')
            throw err;
    }
    return target;
}
function vaultStateDir(vault) {
    const id = (0, node_crypto_1.createHash)('sha256').update(path_1.default.resolve(vault)).digest('hex');
    return path_1.default.resolve(process.env.PENSIEVE_STATE_DIR || path_1.default.join(process.cwd(), '.pensieve'), 'vaults', id);
}
const pending = new Map();
async function withVaultWrite(vault, work) {
    const key = path_1.default.resolve(vault);
    const previous = pending.get(key) || Promise.resolve();
    const next = previous.catch(() => { }).then(work);
    pending.set(key, next);
    try {
        return await next;
    }
    finally {
        if (pending.get(key) === next)
            pending.delete(key);
    }
}
async function writeVaultFile(vault, filename, content, createOnly = false) {
    const target = safeVaultPath(vault, filename);
    await fs_extra_1.default.mkdirp(vault);
    const temporary = path_1.default.join(vault, '.write-' + (0, node_crypto_1.randomUUID)());
    try {
        await fs_extra_1.default.writeFile(temporary, content, { encoding: 'utf8', flag: 'wx' });
        safeVaultPath(vault, filename);
        if (createOnly) {
            // Linking an already-written file publishes it atomically and fails on collision.
            await fs_extra_1.default.link(temporary, target);
        }
        else {
            await fs_extra_1.default.rename(temporary, target);
        }
    }
    finally {
        await fs_extra_1.default.remove(temporary);
    }
}
