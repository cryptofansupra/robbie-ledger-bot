function getAllowedAdminRoleIds() {
    const raw = process.env.ADMIN_ROLE_IDS || "";
    return raw.split(",").map(s => s.trim()).filter(Boolean);
  }
  
  function isAdminMember(member) {
    if (!member) return false;
    const allowed = getAllowedAdminRoleIds();
    if (allowed.length === 0) return false;
    return member.roles.cache.some(role => allowed.includes(role.id));
  }
  
  module.exports = { isAdminMember };
  