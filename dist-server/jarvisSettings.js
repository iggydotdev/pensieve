"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.defaultJarvisSettings = void 0;
exports.readJarvisSettings = readJarvisSettings;
exports.validateJarvisSettings = validateJarvisSettings;
exports.writeJarvisSettings = writeJarvisSettings;
const fs_extra_1 = __importDefault(require("fs-extra"));
const node_path_1 = __importDefault(require("node:path"));
const node_crypto_1 = require("node:crypto");
const gitService_1 = require("./gitService");
const vaultStorage_1 = require("./vaultStorage");
exports.defaultJarvisSettings = { model: '', instructions: '' };
async function readJarvisSettings(vault = (0, gitService_1.getVaultPath)()) {
    try {
        return validateJarvisSettings(await fs_extra_1.default.readJson(node_path_1.default.join((0, vaultStorage_1.vaultStateDir)(vault), 'jarvis-settings.json')));
    }
    catch (err) {
        if (err.code === 'ENOENT')
            return { ...exports.defaultJarvisSettings };
        throw err;
    }
}
function validateJarvisSettings(value) {
    if (!value || typeof value.model !== 'string' || typeof value.instructions !== 'string' ||
        value.model.length > 200 || value.instructions.length > 8000) {
        throw new Error('Choose a model and keep instructions under 8,000 characters.');
    }
    return { model: value.model.trim(), instructions: value.instructions.trim() };
}
async function writeJarvisSettings(value, vault = (0, gitService_1.getVaultPath)()) {
    const settings = validateJarvisSettings(value);
    return (0, vaultStorage_1.withVaultWrite)(vault, async () => {
        const directory = (0, vaultStorage_1.vaultStateDir)(vault);
        await fs_extra_1.default.mkdirp(directory);
        const target = node_path_1.default.join(directory, 'jarvis-settings.json');
        const temporary = target + '.' + (0, node_crypto_1.randomUUID)();
        try {
            await fs_extra_1.default.writeJson(temporary, settings, { spaces: 2 });
            await fs_extra_1.default.rename(temporary, target);
        }
        finally {
            await fs_extra_1.default.remove(temporary);
        }
        return settings;
    });
}
