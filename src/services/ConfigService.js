"use strict";

const fs = require("fs");
const path = require("path");
const { LOG_CHANNELS } = require("../utils/constants");

const CONFIG_FILE = path.join(__dirname, "../../guild-config.json");

const CHANNEL_KEYS = {
  MSG: "msgLogChannel",
  MEMBER: "memberLogChannel",
  VOICE: "voiceLogChannel",
};

/**
 * Persists per-guild log channel configuration in guild-config.json
 * and falls back to .env values when not explicitly set via Discord.
 */
class ConfigService {
  constructor() {
    this.configs = {};
    this.load();
  }

  load() {
    try {
      if (fs.existsSync(CONFIG_FILE)) {
        const raw = fs.readFileSync(CONFIG_FILE, "utf8");
        this.configs = JSON.parse(raw) || {};
      }
    } catch (err) {
      console.error("[CONFIG] Failed to load guild-config.json:", err.message);
      this.configs = {};
    }
  }

  save() {
    try {
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(this.configs, null, 2), "utf8");
    } catch (err) {
      console.error("[CONFIG] Failed to save guild-config.json:", err.message);
    }
  }

  getGuildConfig(guildId) {
    const saved = this.configs[guildId] || {};
    return {
      msgLogChannel: saved.msgLogChannel !== undefined ? saved.msgLogChannel : (LOG_CHANNELS.MSG || null),
      memberLogChannel: saved.memberLogChannel !== undefined ? saved.memberLogChannel : (LOG_CHANNELS.MEMBER || null),
      voiceLogChannel: saved.voiceLogChannel !== undefined ? saved.voiceLogChannel : (LOG_CHANNELS.VOICE || null),
      allowedRoleIds: Array.isArray(saved.allowedRoleIds) ? saved.allowedRoleIds : [],
    };
  }

  setAllowedRoles(guildId, roleIds) {
    if (!this.configs[guildId]) this.configs[guildId] = {};
    this.configs[guildId].allowedRoleIds = Array.isArray(roleIds) ? roleIds : [];
    this.save();
    return this.getGuildConfig(guildId);
  }

  setChannel(guildId, key, channelId) {
    const prop = CHANNEL_KEYS[key];
    if (!prop) throw new Error(`Unknown channel config key: ${key}`);
    if (!this.configs[guildId]) this.configs[guildId] = {};
    this.configs[guildId][prop] = channelId || null;
    this.save();
    return this.getGuildConfig(guildId);
  }

  resetGuildConfig(guildId) {
    delete this.configs[guildId];
    this.save();
    return this.getGuildConfig(guildId);
  }

  async resolveLogChannel(guild, key) {
    if (!guild) return null;
    const cfg = this.getGuildConfig(guild.id);
    const prop = CHANNEL_KEYS[key];
    const channelId = prop ? cfg[prop] : null;
    if (!channelId) return null;

    const cached = guild.channels.cache.get(channelId);
    if (cached && cached.isTextBased()) return cached;

    try {
      const fetched = await guild.channels.fetch(channelId);
      if (fetched && fetched.isTextBased()) return fetched;
    } catch (_) {}

    return null;
  }
}

module.exports = new ConfigService();
