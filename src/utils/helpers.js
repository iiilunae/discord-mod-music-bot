"use strict";

const { PermissionFlagsBits } = require("discord.js");
const { CREATOR_ID } = require("./constants");

function parseDuration(input) {
  if (!input) return null;
  const str = input.trim().toLowerCase();

  // If plain digits: treat as minutes
  if (/^\d+$/.test(str)) {
    return parseInt(str, 10) * 60 * 1000;
  }

  const regex = /(\d+)\s*(s|sec|seconds?|m|min|minutes?|h|hr|hours?|d|days?|w|weeks?)/g;
  let match;
  let totalMs = 0;
  let matchedAny = false;

  while ((match = regex.exec(str)) !== null) {
    matchedAny = true;
    const val = parseInt(match[1], 10);
    const unit = match[2][0];

    if (unit === "s") totalMs += val * 1000;
    else if (unit === "m") totalMs += val * 60 * 1000;
    else if (unit === "h") totalMs += val * 60 * 60 * 1000;
    else if (unit === "d") totalMs += val * 24 * 60 * 60 * 1000;
    else if (unit === "w") totalMs += val * 7 * 24 * 60 * 60 * 1000;
  }

  if (!matchedAny || totalMs <= 0) return null;
  return totalMs;
}

function formatDuration(ms) {
  if (!ms || ms <= 0) return "دائم / غير محدد";
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s} ثانية`;
  const m = Math.floor(s / 60);
  if (m < 60) {
    const remSec = s % 60;
    return remSec > 0 ? `${m} دقيقة و ${remSec} ثانية` : `${m} دقيقة`;
  }
  const h = Math.floor(m / 60);
  if (h < 24) {
    const remMin = m % 60;
    return remMin > 0 ? `${h} ساعة و ${remMin} دقيقة` : `${h} ساعة`;
  }
  const d = Math.floor(h / 24);
  const remH = h % 24;
  return remH > 0 ? `${d} يوم و ${remH} ساعة` : `${d} يوم`;
}

function isAdminOnly(member) {
  if (!member || !member.guild) return false;
  if (member.id === CREATOR_ID) return true;
  if (member.id === member.guild.ownerId) return true;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  if (process.env.ADMIN_ROLE_ID && member.roles.cache.has(process.env.ADMIN_ROLE_ID)) return true;
  return false;
}

function checkRoleHierarchy(adminMember, targetMember, botMember) {
  if (!targetMember) return "❌ تعذر العثور على العضو في السيرفر.";

  // Easter Egg Check: Creator Immunity
  if (targetMember.id === CREATOR_ID) {
    return "👑 لا يمكنني الانقلاب على صانعي";
  }

  // Server Owner protection
  if (targetMember.id === targetMember.guild.ownerId) {
    return "❌ لا يمكن تطبيق عقوبة على مالك السيرفر (Server Owner).";
  }

  // Bot protection
  if (targetMember.user.bot) {
    return "❌ لا يمكن معاقبة البوتات.";
  }

  // Admin vs Target Role Hierarchy
  if (adminMember.id !== adminMember.guild.ownerId && adminMember.id !== CREATOR_ID) {
    if (adminMember.roles.highest.position <= targetMember.roles.highest.position) {
      return (
        `❌ لا يمكنك معاقبة **${targetMember.user.tag}** لأن رتبته (${targetMember.roles.highest.name}) ` +
        `أعلى من رتبتك أو مساوية لها.`
      );
    }
  }

  // Bot vs Target Role Hierarchy
  if (botMember && botMember.roles.highest.position <= targetMember.roles.highest.position) {
    return (
      `❌ لا يملك البوت صلاحية كافية لمعاقبة **${targetMember.user.tag}** (${targetMember.roles.highest.name}). ` +
      `يرجى رفع رتبة البوت في إعدادات السيرفر.`
    );
  }

  return null;
}

async function getOrCreateMutedRole(guild) {
  let mutedRole = guild.roles.cache.find(
    (r) => r.name.toLowerCase() === "muted" || r.name === "مكتوم"
  );

  if (!mutedRole) {
    try {
      mutedRole = await guild.roles.create({
        name: "Muted",
        color: 0x6b7280,
        permissions: [],
        reason: "ModBot Auto-created Muted Role",
      });

      for (const channel of guild.channels.cache.values()) {
        try {
          if (channel.isTextBased && channel.isTextBased()) {
            await channel.permissionOverwrites.create(mutedRole, {
              SendMessages: false,
              AddReactions: false,
              CreatePublicThreads: false,
              CreatePrivateThreads: false,
              SendMessagesInThreads: false,
            });
          } else if (channel.isVoiceBased && channel.isVoiceBased()) {
            await channel.permissionOverwrites.create(mutedRole, {
              Speak: false,
              Stream: false,
            });
          }
        } catch (_) {}
      }
    } catch (err) {
      console.error("[ERROR] Could not create Muted role:", err);
      return null;
    }
  }
  return mutedRole;
}

module.exports = {
  parseDuration,
  formatDuration,
  isAdminOnly,
  checkRoleHierarchy,
  getOrCreateMutedRole,
};
