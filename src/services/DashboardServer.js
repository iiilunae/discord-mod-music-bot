"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const { Server } = require("socket.io");
const { AttachmentBuilder } = require("discord.js");
const configService = require("./ConfigService");
const hierarchyGuard = require("./HierarchyGuard");

const DM_HISTORY_FILE = path.join(__dirname, "../../dm-history.json");
const SESSION_COOKIE = "modbot_session";
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Web Dashboard Server (Express + Socket.IO + Discord OAuth2)
 * Serves ./public and enforces Discord role-based authentication.
 */
class DashboardServer {
  constructor() {
    this.client = null;
    this.io = null;
    this.server = null;
    this.logs = [];
    this.maxLogs = 300;
    this.dms = {};
    this.sessionSecret =
      process.env.DASHBOARD_SESSION_SECRET ||
      crypto.createHash("sha256").update(process.env.BOT_TOKEN || "modbot-fallback-secret").digest("hex");
    this.loadDms();
  }

  loadDms() {
    try {
      if (fs.existsSync(DM_HISTORY_FILE)) {
        this.dms = JSON.parse(fs.readFileSync(DM_HISTORY_FILE, "utf8")) || {};
      }
    } catch (_) {
      this.dms = {};
    }
  }

  saveDms() {
    try {
      fs.writeFileSync(DM_HISTORY_FILE, JSON.stringify(this.dms, null, 2), "utf8");
    } catch (_) { }
  }

  parseCookies(cookieHeader) {
    const out = {};
    if (!cookieHeader) return out;
    for (const part of cookieHeader.split(";")) {
      const idx = part.indexOf("=");
      if (idx === -1) continue;
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      out[k] = v;
    }
    return out;
  }

  signSession(payload) {
    const data = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
    const sig = crypto.createHmac("sha256", this.sessionSecret).update(data).digest("base64url");
    return `${data}.${sig}`;
  }

  verifySession(token) {
    if (!token || !token.includes(".")) return null;
    const [data, sig] = token.split(".");
    const expected = crypto.createHmac("sha256", this.sessionSecret).update(data).digest("base64url");
    if (sig.length !== expected.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    try {
      const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
      if (!parsed || !parsed.id || Date.now() > parsed.exp) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  getOAuthConfig(req) {
    const clientId = process.env.DISCORD_CLIENT_ID || this.client?.user?.id || null;
    const clientSecret = process.env.DISCORD_CLIENT_SECRET || null;
    const proto = req.headers["x-forwarded-proto"] || req.protocol || "http";
    const host = req.get("host");
    const redirectUri = process.env.DISCORD_REDIRECT_URI || `${proto}://${host}/auth/callback`;
    return {
      clientId,
      clientSecret,
      redirectUri,
      configured: Boolean(clientId && clientSecret),
    };
  }

  async isUserAuthorized(userId) {
    if (!this.client || !this.client.isReady()) return { allowed: false, reason: "البوت غير متصل بعد" };
    if (userId === hierarchyGuard.creatorId) return { allowed: true, member: null };

    for (const guild of this.client.guilds.cache.values()) {
      const member =
        guild.members.cache.get(userId) ||
        (await guild.members.fetch(userId).catch(() => null));
      if (member && hierarchyGuard.isAdmin(member)) {
        return { allowed: true, member };
      }
    }
    return { allowed: false, reason: "حسابك لا يملك صلاحيات إدارية أو رتبة عالية في السيرفر." };
  }

  async getAuthenticatedSession(cookieHeader) {
    const cookies = this.parseCookies(cookieHeader);
    const session = this.verifySession(cookies[SESSION_COOKIE]);
    if (!session) return null;
    const check = await this.isUserAuthorized(session.id);
    if (!check.allowed) return null;
    return session;
  }

  pushDmMessage({ userId, username, tag, avatar, content, direction }) {
    if (!userId) return null;
    if (!this.dms[userId]) {
      this.dms[userId] = {
        userId,
        username: username || userId,
        tag: tag || username || userId,
        avatar: avatar || null,
        messages: [],
        lastTimestamp: 0,
      };
    }
    const convo = this.dms[userId];
    if (username) convo.username = username;
    if (tag) convo.tag = tag;
    if (avatar) convo.avatar = avatar;

    const msg = {
      content,
      direction: direction === "out" ? "out" : "in",
      timestamp: Date.now(),
    };
    convo.messages.push(msg);
    if (convo.messages.length > 100) convo.messages.shift();
    convo.lastTimestamp = msg.timestamp;
    this.saveDms();

    if (this.io) {
      this.io.emit("new_dm", { userId, convo, message: msg });
    }
    return msg;
  }

  start(client) {
    this.client = client;
    const app = express();
    this.server = http.createServer(app);
    this.io = new Server(this.server, { cors: { origin: "*" } });

    this.io.use(async (socket, next) => {
      const session = await this.getAuthenticatedSession(socket.handshake.headers?.cookie);
      if (!session) return next(new Error("UNAUTHORIZED"));
      socket.user = session;
      next();
    });

    app.use(cors());
    app.use(express.json({ limit: "15mb" }));
    app.use(express.static(path.join(__dirname, "../../public")));

    this.registerAuthRoutes(app);
    this.registerRoutes(app);

    const port = parseInt(process.env.PORT || "3000", 10);
    const host = process.env.HOST || "0.0.0.0";
    this.server.listen(port, host, () => {
      console.log(`[DASHBOARD] Web dashboard running on http://${host}:${port}`);
    });
  }

  pushLog(logEntry) {
    const entry = { timestamp: Date.now(), ...logEntry };
    this.logs.unshift(entry);
    if (this.logs.length > this.maxLogs) this.logs.pop();
    if (this.io) this.io.emit("new_log", entry);
  }

  emitTimeoutsUpdated() {
    if (this.io) this.io.emit("timeouts_updated");
  }

  pushChannelMessage(msg) {
    if (this.io) this.io.emit("new_channel_message", msg);
  }

  buildDiscordAttachment(attachment) {
    if (!attachment || !attachment.dataBase64) return null;
    const raw = attachment.dataBase64.includes(",")
      ? attachment.dataBase64.split(",")[1]
      : attachment.dataBase64;
    const buffer = Buffer.from(raw, "base64");
    return new AttachmentBuilder(buffer, { name: attachment.name || "image.png" });
  }

  formatMember(m) {
    const isMuted = m.roles.cache.some(
      (r) => r.name.toLowerCase() === "muted" || r.name === "مكتوم"
    );
    return {
      id: m.id,
      username: m.user.username,
      displayName: m.displayName,
      tag: m.user.tag || m.user.username,
      avatar: m.user.displayAvatarURL({ dynamic: true }),
      isTimedOut: m.isCommunicationDisabled(),
      isMuted,
      communicationDisabledUntilTimestamp: m.communicationDisabledUntilTimestamp || null,
      highestRole: m.roles.highest?.name || "@everyone",
    };
  }

  async resolveExecChannel(guild, channelId) {
    if (!channelId) return null;
    const ch =
      guild.channels.cache.get(channelId) ||
      (await guild.channels.fetch(channelId).catch(() => null));
    return ch && ch.isTextBased() ? ch : null;
  }

  registerAuthRoutes(app) {
    app.get("/auth/me", async (req, res) => {
      const oauth = this.getOAuthConfig(req);
      const session = await this.getAuthenticatedSession(req.headers.cookie);
      res.json({
        authenticated: Boolean(session),
        oauthConfigured: oauth.configured,
        redirectUri: oauth.redirectUri,
        user: session ? { id: session.id, username: session.username, tag: session.tag, avatar: session.avatar } : null,
      });
    });

    app.get("/auth/login", (req, res) => {
      const oauth = this.getOAuthConfig(req);
      if (!oauth.configured) {
        return res.status(500).send(
          `<html dir="rtl"><body style="font-family:sans-serif;background:#0b1120;color:#e2e8f0;padding:40px;text-align:center;">
            <h2>⚙️ تسجيل الدخول غير مفعّل بعد</h2>
            <p>أضف <code>DISCORD_CLIENT_SECRET</code> في ملف <code>.env</code> وأضف هذا الرابط في OAuth2 Redirects:</p>
            <p><code>${oauth.redirectUri}</code></p>
            <a href="/" style="color:#34d399;">العودة</a>
          </body></html>`
        );
      }
      const params = new URLSearchParams({
        client_id: oauth.clientId,
        redirect_uri: oauth.redirectUri,
        response_type: "code",
        scope: "identify",
      });
      res.redirect(`https://discord.com/oauth2/authorize?${params.toString()}`);
    });

    app.get("/auth/callback", async (req, res) => {
      try {
        const code = req.query.code;
        if (!code) return res.redirect("/");

        const oauth = this.getOAuthConfig(req);
        if (!oauth.configured) return res.redirect("/");

        const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: oauth.clientId,
            client_secret: oauth.clientSecret,
            grant_type: "authorization_code",
            code,
            redirect_uri: oauth.redirectUri,
          }),
        });

        const tokenData = await tokenRes.json();
        if (!tokenData.access_token) {
          return res.status(401).send("فشل التحقق من حساب ديسكورد. <a href='/'>حاول مرة أخرى</a>");
        }

        const userRes = await fetch("https://discord.com/api/users/@me", {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        });
        const user = await userRes.json();
        if (!user || !user.id) {
          return res.status(401).send("تعذر جلب بيانات المستخدم.");
        }

        const authCheck = await this.isUserAuthorized(user.id);
        if (!authCheck.allowed) {
          return res.status(403).send(
            `<html dir="rtl"><body style="font-family:sans-serif;background:#0b1120;color:#f87171;padding:40px;text-align:center;">
              <h2>⛔ غير مصرح لك بالدخول</h2>
              <p>${authCheck.reason}</p>
              <a href="/auth/logout" style="color:#34d399;">تسجيل الخروج والمحاولة بحساب آخر</a>
            </body></html>`
          );
        }

        const avatarUrl = user.avatar
          ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png`
          : "https://cdn.discordapp.com/embed/avatars/0.png";

        const signed = this.signSession({
          id: user.id,
          username: user.global_name || user.username,
          tag: user.username,
          avatar: avatarUrl,
          exp: Date.now() + SESSION_TTL_MS,
        });

        res.setHeader(
          "Set-Cookie",
          `${SESSION_COOKIE}=${encodeURIComponent(signed)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
        );
        res.redirect("/");
      } catch (err) {
        console.error("[DASHBOARD-AUTH]", err);
        res.status(500).send("حدث خطأ أثناء تسجيل الدخول.");
      }
    });

    app.get("/auth/logout", (req, res) => {
      res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
      res.redirect("/");
    });
  }

  registerRoutes(app) {
    const requireAuth = async (req, res, next) => {
      const session = await this.getAuthenticatedSession(req.headers.cookie);
      if (!session) {
        return res.status(401).json({ success: false, error: "يرجى تسجيل الدخول بحساب إداري أولاً" });
      }
      req.adminUser = session;
      next();
    };

    app.get("/api/status", async (req, res) => {
      const oauth = this.getOAuthConfig(req);
      const session = await this.getAuthenticatedSession(req.headers.cookie);
      if (!session) {
        return res.json({
          online: Boolean(this.client?.isReady()),
          authenticated: false,
          oauthConfigured: oauth.configured,
        });
      }

      if (!this.client || !this.client.isReady()) {
        return res.json({ online: false, authenticated: true, user: session });
      }
      const guilds = this.client.guilds.cache.map((g) => ({
        id: g.id,
        name: g.name,
        memberCount: g.memberCount,
        icon: g.iconURL({ dynamic: true }),
      }));
      res.json({
        online: true,
        authenticated: true,
        oauthConfigured: oauth.configured,
        user: session,
        ping: Math.round(this.client.ws.ping),
        bot: {
          id: this.client.user.id,
          username: this.client.user.username,
          tag: this.client.user.tag,
        },
        guilds,
      });
    });

    app.get("/api/logs", requireAuth, (req, res) => {
      res.json(this.logs);
    });

    app.get("/api/dms", requireAuth, (req, res) => {
      const list = Object.values(this.dms).sort((a, b) => (b.lastTimestamp || 0) - (a.lastTimestamp || 0));
      res.json(list);
    });

    app.post("/api/dms/reply", requireAuth, async (req, res) => {
      try {
        const { userId, content, attachment } = req.body;
        const text = (content || "").trim();
        const file = this.buildDiscordAttachment(attachment);
        if (!userId || (!text && !file)) {
          return res.status(400).json({ success: false, error: "يرجى تحديد المستخدم وكتابة رسالة أو إرفاق صورة" });
        }
        const user = await this.client.users.fetch(userId.trim()).catch(() => null);
        if (!user) {
          return res.status(404).json({ success: false, error: "تعذر العثور على المستخدم" });
        }
        const payload = {};
        if (text) payload.content = text;
        if (file) payload.files = [file];
        const sent = await user.send(payload);
        const attText = sent.attachments?.size ? ` [صورة: ${sent.attachments.first().url}]` : "";
        const msg = this.pushDmMessage({
          userId: user.id,
          username: user.username,
          tag: user.tag || user.username,
          avatar: user.displayAvatarURL({ dynamic: true }),
          content: (text + attText).trim(),
          direction: "out",
        });
        res.json({ success: true, message: msg });
      } catch (err) {
        res.status(500).json({ success: false, error: err.message });
      }
    });

    app.get("/api/guilds/:guildId/members", requireAuth, async (req, res) => {
      try {
        const guild = this.client?.guilds.cache.get(req.params.guildId);
        if (!guild) return res.status(404).json({ error: "Guild not found" });

        const q = (req.query.q || "").trim();

        if (/^\d{15,22}$/.test(q)) {
          const single =
            guild.members.cache.get(q) ||
            (await guild.members.fetch(q).catch(() => null));
          return res.json(single && !single.user.bot ? [this.formatMember(single)] : []);
        }

        await guild.members.fetch().catch(() => { });
        const lower = q.toLowerCase();

        const matched = guild.members.cache
          .filter((m) => {
            if (m.user.bot) return false;
            if (!lower) return true;
            return (
              m.user.username.toLowerCase().includes(lower) ||
              m.displayName.toLowerCase().includes(lower) ||
              (m.user.tag && m.user.tag.toLowerCase().includes(lower)) ||
              m.id.includes(lower)
            );
          })
          .map((m) => this.formatMember(m))
          .sort((a, b) => a.displayName.localeCompare(b.displayName, "ar"));

        res.json(matched);
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    });

    app.get("/api/guilds/:guildId/channels", requireAuth, async (req, res) => {
      try {
        const guild = this.client?.guilds.cache.get(req.params.guildId);
        if (!guild) return res.status(404).json({ error: "Guild not found" });

        await guild.channels.fetch().catch(() => { });
        await guild.roles.fetch().catch(() => { });
        const channels = guild.channels.cache
          .filter((ch) => ch.isTextBased() && !ch.isThread())
          .sort((a, b) => (a.rawPosition ?? 0) - (b.rawPosition ?? 0))
          .map((ch) => ({
            id: ch.id,
            name: ch.name,
            parentId: ch.parentId || null,
            parentName: ch.parent?.name || null,
          }));

        const roles = guild.roles.cache
          .filter((r) => r.id !== guild.id && !r.managed)
          .sort((a, b) => b.position - a.position)
          .map((r) => ({ id: r.id, name: r.name, color: r.hexColor }));

        const config = configService.getGuildConfig(guild.id);
        res.json({ channels, roles, config });
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    });

    // Fetch recent messages in a server text channel
    app.get("/api/guilds/:guildId/channels/:channelId/messages", requireAuth, async (req, res) => {
      try {
        const guild = this.client?.guilds.cache.get(req.params.guildId);
        if (!guild) return res.status(404).json({ error: "Guild not found" });

        const channel = await this.resolveExecChannel(guild, req.params.channelId);
        if (!channel) return res.status(404).json({ error: "Channel not found" });

        const fetched = await channel.messages.fetch({ limit: 40 });
        const byId = new Map(fetched.map((m) => [m.id, m]));
        const messages = Array.from(fetched.values())
          .reverse()
          .map((m) => {
            const attachments = m.attachments?.size
              ? Array.from(m.attachments.values()).map((a) => ({
                url: a.url,
                name: a.name,
                contentType: a.contentType || "",
              }))
              : [];
            let replyTo = null;
            if (m.reference?.messageId && byId.has(m.reference.messageId)) {
              const ref = byId.get(m.reference.messageId);
              replyTo = {
                id: ref.id,
                author: ref.member?.displayName || ref.author?.username || "Unknown",
                content: (ref.content || "[مرفق]").slice(0, 80),
              };
            }
            return {
              id: m.id,
              channelId: channel.id,
              author: m.member?.displayName || m.author?.username || "Unknown",
              avatar: m.author?.displayAvatarURL({ dynamic: true }) || null,
              isBot: Boolean(m.author?.bot),
              content: m.content || "",
              attachments,
              replyTo,
              timestamp: m.createdTimestamp,
            };
          });

        res.json(messages);
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    });

    // Send a message (with optional reply & image/file attachment) to a server text channel
    app.post("/api/guilds/:guildId/channels/:channelId/send", requireAuth, async (req, res) => {
      try {
        const guild = this.client?.guilds.cache.get(req.params.guildId);
        if (!guild) return res.status(404).json({ success: false, error: "السيرفر غير موجود" });

        const channel = await this.resolveExecChannel(guild, req.params.channelId);
        if (!channel) return res.status(404).json({ success: false, error: "القناة غير موجودة" });

        const content = (req.body?.content || "").trim();
        const replyToMessageId = req.body?.replyToMessageId || null;
        const file = this.buildDiscordAttachment(req.body?.attachment);

        if (!content && !file) {
          return res.status(400).json({ success: false, error: "اكتب رسالة أو أرفق صورة" });
        }

        const payload = {};
        if (content) payload.content = content;
        if (file) payload.files = [file];
        if (replyToMessageId) {
          payload.reply = { messageReference: replyToMessageId, failIfNotExists: false };
        }

        const sent = await channel.send(payload);
        const attachments = sent.attachments?.size
          ? Array.from(sent.attachments.values()).map((a) => ({
            url: a.url,
            name: a.name,
            contentType: a.contentType || "",
          }))
          : [];

        const msgObj = {
          guildId: guild.id,
          channelId: channel.id,
          id: sent.id,
          author: this.client.user.username,
          avatar: this.client.user.displayAvatarURL({ dynamic: true }),
          isBot: true,
          content: sent.content || "",
          attachments,
          replyTo: replyToMessageId ? { id: replyToMessageId, author: "رد على رسالة", content: "" } : null,
          timestamp: sent.createdTimestamp,
        };
        this.pushChannelMessage(msgObj);
        res.json({ success: true, message: msgObj });
      } catch (err) {
        res.status(500).json({ success: false, error: err.message });
      }
    });

    // GIF Search & Trending endpoint (Tenor public web + curated fallback)
    app.get("/api/gifs", requireAuth, async (req, res) => {
      const q = (req.query.q || "").trim();
      const isTrending = req.query.trending === "1" || !q;
      const fallback = [
        { url: "https://media.tenor.com/x8v1oNUOmg4AAAAC/rickroll-roll.gif", preview: "https://media.tenor.com/x8v1oNUOmg4AAAAM/rickroll-roll.gif", title: "Dance" },
        { url: "https://media.tenor.com/7zK_7-g5R4EAAAAC/thumbs-up-ok.gif", preview: "https://media.tenor.com/7zK_7-g5R4EAAAAM/thumbs-up-ok.gif", title: "Thumbs Up" },
        { url: "https://media.tenor.com/2roX3uxz_68AAAAC/cat-cat-meme.gif", preview: "https://media.tenor.com/2roX3uxz_68AAAAM/cat-cat-meme.gif", title: "Cat" },
      ];
      try {
        const slug = encodeURIComponent(q.toLowerCase().replace(/\s+/g, "-"));
        const targetUrl = isTrending
          ? "https://tenor.com/"
          : `https://tenor.com/search/${slug}-gifs`;
        const r = await fetch(targetUrl, {
          headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
        });
        const html = await r.text();
        const matches = [...new Set(html.match(/https:\/\/media\.tenor\.com\/[A-Za-z0-9_-]+AAAAM\/[A-Za-z0-9_.-]+\.gif/g) || [])];
        if (matches.length > 0) {
          const items = matches.slice(0, 24).map((previewUrl) => ({
            url: previewUrl.replace("AAAAM/", "AAAAC/"),
            preview: previewUrl,
            title: q || "Trending GIF",
          }));
          return res.json(items);
        }
      } catch (_) { }
      res.json(fallback);
    });

    app.post("/api/guilds/:guildId/config", requireAuth, (req, res) => {
      try {
        const guild = this.client?.guilds.cache.get(req.params.guildId);
        if (!guild) return res.status(404).json({ success: false, error: "Guild not found" });

        const { msgLogChannel, memberLogChannel, voiceLogChannel, allowedRoleIds } = req.body;
        if (msgLogChannel !== undefined) configService.setChannel(guild.id, "MSG", msgLogChannel || null);
        if (memberLogChannel !== undefined) configService.setChannel(guild.id, "MEMBER", memberLogChannel || null);
        if (voiceLogChannel !== undefined) configService.setChannel(guild.id, "VOICE", voiceLogChannel || null);
        if (Array.isArray(allowedRoleIds)) configService.setAllowedRoles(guild.id, allowedRoleIds);

        res.json({ success: true, config: configService.getGuildConfig(guild.id) });
      } catch (err) {
        res.status(500).json({ success: false, error: err.message });
      }
    });

    app.get("/api/guilds/:guildId/timedout", requireAuth, async (req, res) => {
      try {
        const guild = this.client?.guilds.cache.get(req.params.guildId);
        if (!guild) return res.status(404).json({ error: "Guild not found" });

        await guild.members.fetch().catch(() => { });
        const now = Date.now();
        const list = guild.members.cache
          .filter((m) => m.isCommunicationDisabled() && m.communicationDisabledUntilTimestamp > now)
          .map((m) => ({
            ...this.formatMember(m),
            timeoutReason: "",
          }));

        res.json(list);
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    });

    app.post("/api/moderation/action", requireAuth, async (req, res) => {
      try {
        const { guildId, memberId, action, durationMs, reason, channelId } = req.body;
        const guild = this.client?.guilds.cache.get(guildId);
        if (!guild) return res.status(404).json({ success: false, error: "السيرفر غير موجود" });

        const moderationService = require("./ModerationService");
        const execChannel = await this.resolveExecChannel(guild, channelId);
        const moderatorObj = {
          id: req.adminUser.id,
          tag: req.adminUser.tag || req.adminUser.username,
          username: req.adminUser.username,
          displayAvatarURL: () => req.adminUser.avatar,
        };

        if (action === "unban") {
          if (!memberId) return res.status(400).json({ success: false, error: "يرجى إدخال User ID" });
          await moderationService.applyUnban(
            guild,
            memberId.trim(),
            moderatorObj,
            reason || "فك حظر عبر لوحة التحكم",
            execChannel
          );
          this.pushLog({ type: "MOD", action: "UNBAN", user: memberId, moderator: moderatorObj.username, reason: reason || "فك حظر" });
          this.emitTimeoutsUpdated();
          return res.json({ success: true });
        }

        const member =
          guild.members.cache.get(memberId) ||
          (await guild.members.fetch(memberId).catch(() => null));
        if (!member) return res.status(404).json({ success: false, error: "العضو غير موجود في السيرفر" });

        const ms = durationMs ? parseInt(durationMs, 10) : null;

        if (action === "timeout") {
          if (!ms || ms <= 0) return res.status(400).json({ success: false, error: "مدة غير صالحة" });
          await moderationService.applyTimeout(guild, member, moderatorObj, ms, reason, execChannel);
        } else if (action === "untimeout") {
          await moderationService.removeTimeout(guild, member, moderatorObj, reason, execChannel);
        } else if (action === "mute") {
          await moderationService.applyMute(guild, member, moderatorObj, ms, reason, execChannel);
        } else if (action === "unmute") {
          await moderationService.removeMute(guild, member, moderatorObj, reason, execChannel);
        } else if (action === "tempban") {
          if (!ms || ms <= 0) return res.status(400).json({ success: false, error: "مدة الحظر مطلوبة" });
          await moderationService.applyTempBan(guild, member.user, moderatorObj, ms, reason, execChannel);
        } else if (action === "kick") {
          await moderationService.applyKick(guild, member, moderatorObj, reason, execChannel);
        } else {
          return res.status(400).json({ success: false, error: "إجراء غير معروف" });
        }

        this.pushLog({
          type: "MOD",
          action: action.toUpperCase(),
          user: member.user.tag || member.user.username,
          moderator: moderatorObj.username,
          reason: reason || "عبر لوحة التحكم",
        });
        this.emitTimeoutsUpdated();
        res.json({ success: true });
      } catch (err) {
        res.status(500).json({ success: false, error: err.message });
      }
    });

    app.post("/api/moderation/timeout", requireAuth, async (req, res) => {
      try {
        const { guildId, memberId, durationMs, reason, channelId } = req.body;
        const guild = this.client?.guilds.cache.get(guildId);
        if (!guild) return res.status(404).json({ success: false, error: "السيرفر غير موجود" });

        const member =
          guild.members.cache.get(memberId) ||
          (await guild.members.fetch(memberId).catch(() => null));
        if (!member) return res.status(404).json({ success: false, error: "العضو غير موجود" });

        const ms = parseInt(durationMs, 10);
        if (!ms || ms <= 0) return res.status(400).json({ success: false, error: "مدة غير صالحة" });

        const moderationService = require("./ModerationService");
        const execChannel = await this.resolveExecChannel(guild, channelId);
        await moderationService.applyTimeout(
          guild,
          member,
          { id: req.adminUser.id, tag: req.adminUser.tag, username: req.adminUser.username, displayAvatarURL: () => req.adminUser.avatar },
          ms,
          reason || "عبر لوحة التحكم (Dashboard)",
          execChannel
        );

        this.pushLog({
          type: "MOD",
          action: "TIMEOUT",
          user: member.user.tag || member.user.username,
          moderator: req.adminUser.username,
          reason: reason || "عبر لوحة التحكم",
        });
        this.emitTimeoutsUpdated();

        res.json({ success: true });
      } catch (err) {
        res.status(500).json({ success: false, error: err.message });
      }
    });

    app.post("/api/moderation/untimeout", requireAuth, async (req, res) => {
      try {
        const { guildId, memberId, reason, channelId } = req.body;
        const guild = this.client?.guilds.cache.get(guildId);
        if (!guild) return res.status(404).json({ success: false, error: "السيرفر غير موجود" });

        const member =
          guild.members.cache.get(memberId) ||
          (await guild.members.fetch(memberId).catch(() => null));
        if (!member) return res.status(404).json({ success: false, error: "العضو غير موجود" });

        const moderationService = require("./ModerationService");
        const execChannel = await this.resolveExecChannel(guild, channelId);
        await moderationService.removeTimeout(
          guild,
          member,
          { id: req.adminUser.id, tag: req.adminUser.tag, username: req.adminUser.username, displayAvatarURL: () => req.adminUser.avatar },
          reason || "فك عبر لوحة التحكم (Dashboard)",
          execChannel
        );

        this.pushLog({
          type: "MOD",
          action: "UNTIMEOUT",
          user: member.user.tag || member.user.username,
          moderator: req.adminUser.username,
          reason: reason || "فك عبر لوحة التحكم",
        });
        this.emitTimeoutsUpdated();

        res.json({ success: true });
      } catch (err) {
        res.status(500).json({ success: false, error: err.message });
      }
    });
  }
}

module.exports = new DashboardServer();
