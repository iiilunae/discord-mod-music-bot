"use strict";

const { PermissionFlagsBits } = require("discord.js");
const { CREATOR_ID } = require("../utils/constants");
const configService = require("./ConfigService");

/**
 * Object-Oriented Security & Hierarchy Guard
 */
class HierarchyGuard {
  constructor() {
    this.creatorId = CREATOR_ID;
  }

  /**
   * Verifies if a member holds administrator or leadership privileges.
   */
  isAdmin(member) {
    if (!member || !member.guild) return false;
    if (member.id === this.creatorId) return true;
    if (member.id === member.guild.ownerId) return true;
    if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;

    const cfg = configService.getGuildConfig(member.guild.id);
    if (cfg.allowedRoleIds && cfg.allowedRoleIds.length > 0) {
      if (member.roles.cache.some((r) => cfg.allowedRoleIds.includes(r.id))) return true;
    }

    if (process.env.ADMIN_ROLE_ID && member.roles.cache.has(process.env.ADMIN_ROLE_ID)) return true;
    return false;
  }

  /**
   * Validates if the admin and the bot can execute moderation against the target.
   * Returns null if permitted, or an Arabic error string if blocked.
   */
  canModerate(adminMember, targetMember, botMember, actionType = "العقوبة") {
    if (!targetMember) return "❌ تعذر العثور على العضو المستهدف في هذا السيرفر.";

    // 1. Easter Egg: Creator Immunity
    if (targetMember.id === this.creatorId) {
      return "👑 لا يمكنني الانقلاب على صانعي";
    }

    // 2. Server Owner Immunity
    if (targetMember.id === targetMember.guild.ownerId) {
      return "❌ لا يمكن تطبيق عقوبة على مالك السيرفر (Server Owner).";
    }

    // 3. Bot Immunity
    if (targetMember.user.bot) {
      return "❌ لا يمكن تطبيق عقوبة على البوتات.";
    }

    // 4. Admin vs Target Role Hierarchy
    if (adminMember.id !== adminMember.guild.ownerId && adminMember.id !== this.creatorId) {
      if (adminMember.roles.highest.position <= targetMember.roles.highest.position) {
        return (
          `❌ لا يمكنك معاقبة **${targetMember.user.tag}** لأن رتبته (${targetMember.roles.highest.name}) ` +
          `أعلى من رتبتك أو مساوية لها.`
        );
      }
    }

    // 5. Bot vs Target Role Hierarchy
    if (botMember && botMember.roles.highest.position <= targetMember.roles.highest.position) {
      return (
        `❌ لا يملك البوت صلاحية كافية لتطبيق ${actionType} على **${targetMember.user.tag}**.\n` +
        `💡 **الحل:** اذهب إلى إعدادات السيرفر (Server Settings) -> الأدوار (Roles)، واسحب رتبة البوت لتكون أعلى من رتبة العضو.`
      );
    }

    // 6. Bot Required Permissions Check
    if (botMember) {
      if (actionType.includes("كتم") || actionType.includes("Timeout")) {
        if (!botMember.permissions.has(PermissionFlagsBits.ModerateMembers) && !botMember.permissions.has(PermissionFlagsBits.Administrator)) {
          return "❌ البوت يفتقر إلى صلاحية `Moderate Members` (كتم الأعضاء). يرجى منح البوت الصلاحية في إعدادات السيرفر.";
        }
      }
      if (actionType.includes("حظر") || actionType.includes("Ban")) {
        if (!botMember.permissions.has(PermissionFlagsBits.BanMembers) && !botMember.permissions.has(PermissionFlagsBits.Administrator)) {
          return "❌ البوت يفتقر إلى صلاحية `Ban Members` (حظر الأعضاء).";
        }
      }
      if (actionType.includes("طرد") || actionType.includes("Kick")) {
        if (!botMember.permissions.has(PermissionFlagsBits.KickMembers) && !botMember.permissions.has(PermissionFlagsBits.Administrator)) {
          return "❌ البوت يفتقر إلى صلاحية `Kick Members` (طرد الأعضاء).";
        }
      }
    }

    return null;
  }
}

const hierarchyGuard = new HierarchyGuard();
module.exports = hierarchyGuard;
