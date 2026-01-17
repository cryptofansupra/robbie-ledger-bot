function parseList(raw) {
  return (raw || "")
    .split(",")
    .map(s => s.trim())
    .filter(Boolean);
}

// ✅ ADMIN BY USER ID (simple & safe)
function isAdminMember(interaction) {
  const allowedUsers = parseList(process.env.ADMIN_USER_IDS);
  const userId = interaction.user?.id;
  if (!userId) return false;
  if (allowedUsers.includes(userId)) return true;

  // Optionnel : fallback roles si tu en veux plus tard
  const allowedRoles = parseList(process.env.ADMIN_ROLE_IDS);
  if (interaction.member && allowedRoles.length) {
    return interaction.member.roles.cache.some(r => allowedRoles.includes(r.id));
  }

  return false;
}

module.exports = { isAdminMember };
