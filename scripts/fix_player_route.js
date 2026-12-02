const fs = require('fs');
const file = 'c:/Users/Николай/Desktop/DashAdmin/src/app/api/promo/player/route.ts';
let content = fs.readFileSync(file, 'utf8');

const target = `phoneNumber: data.phone_number,`;
const replacement = `phoneNumber: data.phone_number,
          steam_link: data.steam_link,
          faceit_link: data.faceit_link,`;

if (content.includes(target)) {
  fs.writeFileSync(file, content.replace(target, replacement));
  console.log("Fixed player response");
} else {
  console.log("Could not find target");
}
