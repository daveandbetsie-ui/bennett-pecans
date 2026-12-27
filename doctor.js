/* Tree Doctor content for pecans in the KZN summer-rainfall area (Bergville / Oliviershoek).
   General guidance only: Shortlands' leaf and soil results, and product labels, always come first. */
window.DOCTOR = {
  months: {
    1: { stage: 'Water stage → shell hardening starts late January', see: 'Nuts growing fast; cut one and clear water runs out. Towards the end of the month the knife starts to meet resistance at the tip.',
      doNow: ['Scab cover every 10–14 days, 7–10 days in wet spells. Spray before rain, not after.', 'Irrigate fully: water stress now gives small nuts and water-stage split.', 'Scout for stink bugs (beat a branch over a sheet in the early morning) and aphids under the leaves.', 'Last week of January: take leaf samples for Shortlands.'],
      watch: ['Scab spots on nut shucks', 'Stink bugs', 'Yellow and black aphids', 'Nuts splitting in the water stage'] },
    2: { stage: 'Shell hardening / gel stage', see: 'The water in the nut turns to clear jelly; the shell goes hard from the tip down.',
      doNow: ['First week of February: finish leaf sampling if not done.', 'Last scab sprays: check each label\'s days-to-harvest against your harvest date.', 'Stink bug control if numbers are up: from now they damage the kernel itself.', 'Keep irrigating.'],
      watch: ['Stink bugs (kernel spot)', 'Scab on shucks', 'Leaf scorch from water stress'] },
    3: { stage: 'Dough / kernel fill', see: 'The jelly sets into a white kernel that fills the shell.',
      doNow: ['Irrigate: water stress now means poorly filled, light kernels.', 'No fungicides close to harvest. Follow label withholding periods.', 'Stink bugs and false codling moth: scout and treat if needed.'],
      watch: ['Stink bugs', 'False codling moth / carob moth in nuts', 'Early leaf drop'] },
    4: { stage: 'Shuck split begins', see: 'Green husks crack open along their seams and show the brown nut.',
      doNow: ['No sprays after shuck split.', 'Prepare harvest equipment, clear under the trees.', 'Check for shuck and kernel rot after rain.'],
      watch: ['Shucks that stay stuck (sticktights)', 'Birds and rodents on open nuts', 'Phytophthora shuck rot after wet weather'] },
    5: { stage: 'Harvest', see: 'Nuts drop as the shucks open. Leaves start to turn yellow.',
      doNow: ['Harvest promptly so nuts don\'t lie on wet ground.', 'Nickel spray before leaf drop if trees showed mouse-ear last spring.', 'Note any poor trees for winter attention.'],
      watch: ['Mould on nuts on the ground', 'Theft', 'Birds'] },
    6: { stage: 'Harvest ends → leaf drop → dormant', see: 'Trees drop their leaves and go dormant.',
      doNow: ['Finish harvest.', 'Remove or mulch old shucks and fallen leaves: scab survives the winter in them.', 'Take soil samples for lime and fertiliser planning.'],
      watch: ['Scab-infected shucks left in the trees', 'Shot hole borer holes in trunks and branches'] },
    7: { stage: 'Dormant (winter)', see: 'Bare trees.',
      doNow: ['Prune dead, crossing and low branches.', 'Lime or gypsum as the soil test recommends (dolomitic lime also adds magnesium).', 'Service the sprayer, check irrigation lines and emitters.'],
      watch: ['Shot hole borer (small round holes, wet staining, sawdust)', 'Crown gall at the base of young trees', 'Frost damage on young trees'] },
    8: { stage: 'Dormant, buds swelling at month end', see: 'Buds start to swell late in the month.',
      doNow: ['Half of the year\'s nitrogen (LAN) and all the phosphate, spread under the trees before rain or irrigation.', 'Start irrigating ahead of bud break if it\'s dry.', 'Plan the spray programme with Shortlands.'],
      watch: ['Dry soil before bud break'] },
    9: { stage: 'Bud break → first leaves (parachute stage)', see: 'Bud scales split and green leaf tips push out; leaves then unfold and hang like small umbrellas.',
      doNow: ['Zinc foliar spray about 2 weeks after bud break, then every 2–3 weeks until shoots stop growing.', 'First nickel spray at the parachute stage.', 'First scab cover at bud break if the weather is wet.'],
      watch: ['Small, crinkled, rosetted leaves (zinc shortage)', 'Blunt, cupped leaf tips (nickel shortage, "mouse-ear")', 'Aphids on new growth'] },
    10: { stage: 'Shoot growth and flowering (pollination)', see: 'Long green catkins shed pollen; small female flowers sit at the shoot tips.',
      doNow: ['The rest of the nitrogen and all the potash, spread under the trees.', 'Boron: 2–3 sprays from just before flowering through pollination; zinc can go in the same tank.', 'Zinc every 2–3 weeks while shoots grow.', 'Scab every 14 days, 7–10 days if it rains often.'],
      watch: ['Scab on young leaves', 'Aphids', 'Poor nut set'] },
    11: { stage: 'Nut set → early water stage', see: 'Small nuts set at the shoot tips and start to grow.',
      doNow: ['Scab cover: never more than 14 days apart from now on.', 'Second nickel spray (30–60 days after the first).', 'Irrigate fully.', 'Keep the tree rows clear of weeds and grass.'],
      watch: ['Scab on leaves and young nuts', 'Stink bugs arriving', 'Aphids'] },
    12: { stage: 'Water stage (nut sizing)', see: 'Nuts grow fast. Cut one open and clear water runs out.',
      doNow: ['The most important scab period: spray every 10–14 days, 7–10 in wet weather, and spray before rain.', 'Irrigate fully; check probes daily.', 'Scout weekly for stink bugs and aphids.', 'Optional boron for water-stage split if Shortlands advises.', 'Top-up nitrogen in December only if leaves look pale.'],
      watch: ['Scab spots on nuts and leaves', 'Stink bugs', 'Aphids and sooty mould', 'Water-stage split'] }
  },
  problems: [
    { k: 'scab', name: 'Pecan scab (fungus)', part: ['leaf', 'nut'], look: 'Small olive-brown to black spots on leaves (often along the veins) and round black spots on nut shucks that can join up and turn the whole shuck black.', why: 'Fungus spread by rain splash. Worst in wet, warm summers like KZN\'s.', fix: 'Keep scab cover on from bud break to shell hardening, every 10–14 days (7–10 in wet spells), spraying before rain. Rotate chemical groups. Clean up old shucks in winter.', q: 'pecan scab leaves nuts' },
    { k: 'zinc', name: 'Zinc shortage ("rosette")', part: ['leaf', 'shoot'], look: 'Small, narrow, crinkled leaves bunched at the shoot tips, yellowing between the veins, short shoots, dead tips in bad cases.', why: 'Too little zinc reaching the new growth; worse in sandy or high-pH soils.', fix: 'Zinc foliar sprays from 2 weeks after bud break every 2–3 weeks until shoots stop growing. Check leaf zinc with Shortlands.', q: 'pecan zinc deficiency rosette leaves' },
    { k: 'nickel', name: 'Nickel shortage ("mouse-ear")', part: ['leaf'], look: 'Small leaflets with blunt, rounded, cupped or curled tips, sometimes with dark tips; looks like mouse ears.', why: 'Too little nickel for the new leaves, often after heavy zinc or high soil pH.', fix: 'Nickel foliar spray at the parachute stage, again 30–60 days later and before leaf drop.', q: 'pecan mouse ear nickel deficiency' },
    { k: 'stinkbug', name: 'Stink bugs', part: ['nut', 'bug'], look: 'Shield-shaped green or grey-brown bugs on nuts. Black pin-prick spots on shucks; later bitter dark spots on kernels, or nuts that drop early.', why: 'Bugs pierce the nut to feed. Before shell hardening nuts drop; after it the kernel gets spotted.', fix: 'Scout early mornings by beating branches over a sheet. If numbers are up, spray a product registered for stink bugs on pecans (check the SAPPA list in the app) and keep weeds under the trees down.', q: 'stink bug on pecan nut South Africa' },
    { k: 'aphid', name: 'Aphids (yellow or black pecan aphid)', part: ['leaf', 'bug'], look: 'Small yellow or black insects under the leaves, sticky honeydew, black sooty mould; black aphid causes yellow blotches that turn brown.', why: 'Sap-sucking insects; build up in hot dry spells or after broad-spectrum sprays kill their predators.', fix: 'Scout under leaves. Ladybirds and lacewings often control them. If heavy, use a registered aphid product; avoid unnecessary broad-spectrum sprays.', q: 'yellow aphids black pecan aphid leaf' },
    { k: 'sooty', name: 'Sooty mould', part: ['leaf'], look: 'Black, soot-like layer on top of leaves that rubs off.', why: 'Fungus growing on honeydew left by aphids or scale.', fix: 'Control the aphids or scale and the mould goes on its own.', q: 'sooty mould pecan leaves' },
    { k: 'mildew', name: 'Powdery mildew', part: ['nut', 'leaf'], look: 'White to grey powdery patches on shucks and leaves; shucks can turn brown.', why: 'Fungus favoured by humid, shaded conditions.', fix: 'Usually controlled by the scab programme; ask Shortlands if it spreads.', q: 'powdery mildew pecan shuck' },
    { k: 'fcm', name: 'False codling moth / carob moth', part: ['nut', 'bug'], look: 'Small caterpillars inside nuts, frass (droppings) at entry holes, nuts that drop or have eaten kernels.', why: 'Moth larvae bore into nuts, especially near citrus or other host crops.', fix: 'Pheromone traps to monitor; sanitation (remove dropped and infested nuts); registered products if numbers justify it.', q: 'false codling moth pecan nut damage' },
    { k: 'pshb', name: 'Polyphagous shot hole borer', part: ['trunk'], look: 'Tiny round holes (like a ballpoint pen tip) in bark, wet or dark staining, sugary or gummy ooze, fine sawdust, wilting branches.', why: 'Tiny beetle that carries a Fusarium fungus into the wood; spreading in SA and found in pecan orchards.', fix: 'Report it and send photos to FABI (University of Pretoria) or SAPPA. Cut and chip or burn infested branches on the farm; don\'t move the wood.', q: 'polyphagous shot hole borer pecan' },
    { k: 'gall', name: 'Crown gall', part: ['trunk'], look: 'Rough, woody swellings at the base of the trunk or on roots, mostly on young trees.', why: 'Soil bacterium entering through wounds.', fix: 'Avoid wounding trunks (weed eaters, implements). Remove badly affected young trees.', q: 'crown gall pecan trunk' },
    { k: 'scorch', name: 'Leaf scorch / water stress', part: ['leaf'], look: 'Brown, dry leaf edges and tips; leaves drop early; small nuts.', why: 'Not enough water reaching the leaves, salt build-up or root damage.', fix: 'Check the probes and emitters; irrigate deeper. Check for salt with a soil test.', q: 'pecan leaf scorch' },
    { k: 'herb', name: 'Herbicide damage', part: ['leaf'], look: 'Twisted, cupped or bleached new leaves, or brown spots on low leaves near where weeds were sprayed.', why: 'Weed or grass spray drift onto the tree, or spray hitting low leaves.', fix: 'Keep the boom low and spray on calm days; keep spray off leaves and green bark. Trees usually outgrow light damage.', q: 'herbicide drift damage pecan leaves' },
    { k: 'split', name: 'Water-stage nut split', part: ['nut'], look: 'Green nuts split open along the side during the water stage, often after heavy rain or irrigation after a dry spell.', why: 'Sudden water uptake bursts the soft nut.', fix: 'Keep watering steady (no long dry spells then a flood). Boron and nickel sprays have reduced it in trials.', q: 'pecan water stage fruit split' }
  ]
};

/* Cattle: conditions and the medicine kit. General guidance only: follow the product label and your vet. */
window.CATTLE = {
  owners: ['Draken Farming Cattle', 'Johan Du Toit Cattle'],
  products: [
    { k: 'maxla', name: 'Maxitet LA (oxytetracycline, long-acting)', mlPerKg: 0.1, route: 'Into the muscle', wd: 28, note: '1 ml per 10 kg. Split big doses over several spots (the label says how much per spot).' },
    { k: 'max10', name: 'Maxitet 10% (oxytetracycline)', mlPerKg: 0.1, route: 'Under the skin or into the muscle', wd: 7, note: '1 ml per 10 kg, usually repeated daily. Vein injections only by a vet.' },
    { k: 'rednil', name: 'Rednil (diminazene) – redwater', mlPerKg: 0.05, max: 57, route: 'Into the muscle', wd: null, note: '1 ml per 20 kg, never more than 57 ml. Split big doses. Check the label for the withdrawal period.' },
    { k: 'duplo', name: 'Duplocillin (penicillin)', route: 'Into the muscle', wd: null, note: 'Follow the label dose. Don\'t give together with Maxitet unless the vet says so.' },
    { k: 'eyeoint', name: 'Eye ointment, cloxacillin (no steroid)', route: 'Into the eye', wd: null, note: 'A quarter to a third of a tube under the lower eyelid, both eyes.' },
    { k: 'eyepow', name: 'Tetracycline eye powder (no steroid)', route: 'Into the eye', wd: null, note: 'Puff into both eyes as the label says.' },
    { k: 'nsaid', name: 'Anti-inflammatory for pain and fever (vet script)', route: 'As the label says', wd: null, note: 'e.g. Inflacam, Ketofen or Rimadyl, from your vet.' },
    { k: 'vitb', name: 'Vitamin B-complex injection', route: 'Into the muscle', wd: null, note: 'Recovery support.' },
    { k: 'pour', name: 'Tick pour-on or dip', route: 'On the skin', wd: null, note: 'e.g. Drastic Deadline, Triatix or Ektoban.' },
    { k: 'worm', name: 'Dewormer (e.g. Ivomec Gold, Cydectin)', route: 'As the label says', wd: null, note: '' },
    { k: 'spray', name: 'Wound spray with fly repellent', route: 'On the wound', wd: 0, note: '' },
    { k: 'bloat', name: 'Bloat remedy', route: 'By mouth', wd: null, note: 'Emergency: call the vet as well.' },
    { k: 'elec', name: 'Calf electrolytes', route: 'By mouth', wd: 0, note: 'Keep feeding milk as well.' },
    { k: 'other', name: 'Other (type it in the note)', route: '', wd: null, note: '' }
  ],
  conditions: [
    { k: 'eye', name: 'Eye problem (pinkeye)', signs: 'Watery, red or cloudy eye, squinting, white spot on the eye.', treat: 'Rinse with clean saline. Steroid-free eye ointment or powder in both eyes. Keep in shade, away from flies and the herd. Ask the vet about Maxitet LA. Vet today if there\'s a white spot, hole or bulge, or the eye is shut tight.', prod: ['eyeoint', 'eyepow', 'maxla'], fu: 2 },
    { k: 'nose', name: 'Snotty nose / pneumonia', signs: 'Snot from the nose, coughing, fast or hard breathing, fever, off feed.', treat: 'Take the temperature (normal 38–39.3°C). Maxitet LA 1 ml per 10 kg into the muscle; anti-inflammatory from the vet. Keep apart, in shade, with water. Vet if no better in 48 hours.', prod: ['maxla', 'max10', 'nsaid'], fu: 2 },
    { k: 'redwater', name: 'Redwater (rooiwater)', signs: 'High fever, red or dark urine, weakness, pale gums, off feed.', treat: 'Rednil 1 ml per 20 kg (max 57 ml), split over several spots. Blood smear to confirm if you can. Vitamin B-complex for recovery. Check tick control. Vet if down or very weak.', prod: ['rednil', 'vitb'], fu: 1 },
    { k: 'gall', name: 'Gallsickness (galsiekte)', signs: 'Pale or yellow gums and eyes, constipation, fever, weight loss, aggression.', treat: 'Maxitet LA or 10% (not Rednil). Laxative and fluids as the vet advises. Vet early: easily confused with redwater.', prod: ['maxla', 'max10'], fu: 2 },
    { k: 'heart', name: 'Heartwater', signs: 'High fever, high-stepping walk, circling, twitching, convulsions.', treat: 'Emergency: Maxitet 10% early, ideally given by the vet. Call the vet now.', prod: ['max10'], fu: 1 },
    { k: 'foot', name: 'Foot rot', signs: 'Swollen foot between the claws, bad smell, cracked skin, lame.', treat: 'Clean the foot. Maxitet LA or Duplocillin (not both). Keep on dry ground. Check the mouth for blisters (foot-and-mouth).', prod: ['maxla', 'duplo'], fu: 3 },
    { k: 'lame', name: 'Limp / lame (other)', signs: 'Limping on one leg, not putting weight on it.', treat: 'Lift and check the hoof for stones, thorns or a wound. If there are blisters on the feet or mouth, or drooling: don\'t move animals, call the state vet (foot-and-mouth).', prod: ['spray', 'maxla', 'nsaid'], fu: 3 },
    { k: 'stiff', name: 'Three-day stiff sickness (driedaesiekte)', signs: 'Sudden stiffness or lameness, lying down, fever, drooling, shaking.', treat: 'Anti-inflammatory from the vet; shade, water and feed within reach. Don\'t give anything by mouth (they can choke). Most recover in about 3 days.', prod: ['nsaid'], fu: 1 },
    { k: 'wound', name: 'Wound / abscess', signs: 'Open wound, swelling, pus.', treat: 'Clean the wound, wound spray with fly repellent. Duplocillin if deep or infected. Drain abscesses only if you know how.', prod: ['spray', 'duplo'], fu: 3 },
    { k: 'bloat', name: 'Bloat', signs: 'Swollen left side, struggling to breathe, kicking at the belly.', treat: 'Emergency: bloat remedy and call the vet. Keep the animal standing and walking.', prod: ['bloat'], fu: 0 },
    { k: 'scour', name: 'Calf diarrhoea (scours)', signs: 'Runny dung, dehydrated (sunken eyes, skin stays pinched), weak.', treat: 'Electrolytes between milk feeds; keep feeding milk. Vet if there\'s blood, the calf is down or not drinking.', prod: ['elec'], fu: 1 },
    { k: 'ticks', name: 'Ticks / lice', signs: 'Ticks under the tail, ears or udder; rubbing, hair loss.', treat: 'Pour-on or dip as the label says. Rotate products if ticks survive.', prod: ['pour'], fu: 14 },
    { k: 'lumpy', name: 'Lumpy skin', signs: 'Firm round lumps on the skin, fever, swollen glands.', treat: 'Call the vet. Vaccinate the rest of the herd. Fly control.', prod: ['maxla', 'nsaid'], fu: 3 },
    { k: 'other', name: 'Other', signs: '', treat: '', prod: [], fu: 0 }
  ],
  watch: [
    'Check at 16h30 when kraaled and again in the morning: anything standing apart, off its feed, ears down, not chewing cud or lagging behind.',
    'Normal temperature 38–39.3°C. Above 39.5°C is suspicious (heat and walking also raise it).',
    'Call the state vet and don\'t move animals for drooling, mouth blisters or sudden lameness (foot-and-mouth), or sudden death with blood from the nose (anthrax: don\'t open the carcass).',
    'Record withdrawal dates: don\'t sell or slaughter an animal before its safe date.'
  ]
};
