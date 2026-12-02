const fs = require('fs');
const file = 'c:/Users/Николай/Desktop/DashAdmin/src/app/promo/components/BottomNav.tsx';
let content = fs.readFileSync(file, 'utf8');

if (!content.includes('Trophy')) {
  content = content.replace('User, Package, Swords', 'User, Package, Swords, Trophy');
}

if (!content.includes('isTournaments = pathname')) {
  content = content.replace('const isProfile = pathname === "/promo/profile";', `const isProfile = pathname === "/promo/profile";\n  const isTournaments = pathname.startsWith("/promo/tournaments");`);
}

const target = `      <Link href="/promo?tab=shop"`;
const replacement = `      <Link href="/promo/tournaments" className={cn("transition-colors", isTournaments ? "text-orange-500" : "text-gray-500 hover:text-white")} title="Турниры">
        <Trophy className="w-6 h-6" />
      </Link>
      <Link href="/promo?tab=shop"`;

if (content.includes(target) && !content.includes('href="/promo/tournaments"')) {
  fs.writeFileSync(file, content.replace(target, replacement));
  console.log("Added tournaments to bottom nav");
} else {
  console.log("Could not find target or already exists");
}
