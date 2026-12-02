const fs = require('fs');
const file = 'c:/Users/Николай/Desktop/DashAdmin/src/components/layout/ClubSidebar.tsx';
let content = fs.readFileSync(file, 'utf8');

if (!content.includes('Trophy')) {
  content = content.replace('Gamepad2,', 'Gamepad2,\n  Trophy,');
}

const regex = /\{\s*href:\s*`\/clubs\/\$\{clubId\}\/dashmatch`/;

const replacement = `{
        href: \`/clubs/\${clubId}/tournaments\`,
        label: "Турниры",
        icon: (
          <Trophy className={cn("shrink-0", isCollapsed ? "h-5 w-5" : "h-4 w-4")} />
        ),
        visible:
          !isExpiredForOwnerUi && (isFullAccess || userRole === "Управляющий"),
      },
      {
        href: \`/clubs/\${clubId}/dashmatch\``;

if (regex.test(content) && !content.includes('href: `/clubs/${clubId}/tournaments`')) {
  fs.writeFileSync(file, content.replace(regex, replacement));
  console.log("Added tournaments to sidebar");
} else {
  console.log("Failed or already exists");
}
