// Lower-limb anatomy as data: nerves, the muscles they drive, skin areas and typical activity in the gait cycle.
// Reference knowledge only. Nothing here is measured on a subject, and nothing here selects or drives stimulation.
// Sources are in SOURCES and in docs/ANATOMY.md.
export const SOURCES=[
  ['Texas Tech University HSC, Nerves of the lower limb','https://anatomy.ttuhscep.edu/anatomytables/nerves_lowerlimb.html'],
  ['Washington University, Neuromuscular: Common peroneal nerve','https://neuromuscular.wustl.edu/nanatomy/cp.htm'],
  ['StatPearls, Lower limb nerves','https://www.ncbi.nlm.nih.gov/sites/books/NBK532304/'],
  ['University of Oklahoma HSC, Muscle activity during the gait cycle','https://ouhsc.edu/bserdac/dthompso/web/gait/kinetics/mmactsum.htm'],
  ['Advances in neuroprosthetic management of foot drop: a review','https://pmc.ncbi.nlm.nih.gov/articles/PMC7093967/']];
const t=(he,en)=>({he,en});
// parent: the nerve it leaves. roots: null when the sources give them only for the parent.
export const NERVES={
  sciatic:{name:t('עצב הסכיאטי','Sciatic nerve'),color:'#c98a00',roots:'L4–S3',muscles:['hamstrings'],
    skin:t('דרך ענפיו: רוב השוק וכף הרגל, חוץ מהצד הפנימי','Through its branches: most of the leg and foot, except the medial side'),
    course:t('יורד מאחורי הירך ומתפצל מעל הברך לעצב הטיביאלי ולפיבולרי המשותף.','Runs down the back of the thigh and splits above the knee into the tibial and common fibular nerves.')},
  tibial:{name:t('העצב הטיביאלי','Tibial nerve'),color:'#1c62c4',parent:'sciatic',roots:null,muscles:['gastrocnemius','soleus','deepPosterior','sole'],
    skin:t('כף הרגל מלמטה ובהונות','Sole of the foot and the toes'),
    course:t('ממשיך במרכז גומת הברך, עמוק לשרירי התאומים והסוליה, ועובר מאחורי הקרסול הפנימי אל כף הרגל.','Continues through the middle of the back of the knee, deep to the calf muscles, and passes behind the inner ankle to the sole.')},
  commonFibular:{name:t('העצב הפיבולרי (פרוניאלי) המשותף','Common fibular (peroneal) nerve'),color:'#b8378f',parent:'sciatic',roots:'L4–S2',muscles:[],
    skin:t('הצד החיצוני של השוק, בחלק העליון','Upper outer side of the leg'),
    course:t('עובר מאחורי ראש הפיבולה ומקיף את צווארה, מכוסה שם רק בעור ובשומן. שם הוא מתפצל לענף עמוק ולענף שטחי.','Passes behind the head of the fibula and around its neck, covered there only by skin and fat, then divides into a deep and a superficial branch.'),
    caution:true,note:t('לניסוי שלנו: אין להדק את רצועת החיישן על ראש הפיבולה. לחץ במקום הזה, למשל מסד רגל, הוא גורם מוכר לפגיעה בעצב. מקם את הרצועה נמוך יותר על השוק.','For our experiment: do not tighten the sensor strap over the head of the fibula. Pressure there, for example from a leg brace, is a known cause of nerve injury. Place the strap lower on the shank.')},
  deepFibular:{name:t('הענף העמוק (פיבולרי עמוק)','Deep fibular nerve'),color:'#0f7f8c',parent:'commonFibular',roots:null,muscles:['tibialisAnterior','toeExtensors'],
    skin:t('הרווח שבין הבוהן לאצבע השנייה','The web between the first and second toes'),
    course:t('יורד במדור הקדמי של השוק אל גב כף הרגל.','Runs down the front compartment of the leg to the top of the foot.'),
    note:t('מפעיל את השרירים שמרימים את כף הרגל. במערכות גירוי לצניחת כף רגל מגרים את העצב הפרוניאלי או את הטיביאליס הקדמי בשלב ההנפה, וחלקן מזהות את השלב בחיישן הטיה.','Drives the muscles that lift the foot. Foot-drop systems stimulate the peroneal nerve or tibialis anterior in the swing phase, and some detect the phase with a tilt sensor.')},
  superficialFibular:{name:t('הענף השטחי (פיבולרי שטחי)','Superficial fibular nerve'),color:'#7a4fd0',parent:'commonFibular',roots:null,muscles:['fibularis'],
    skin:t('קדמת השוק בחלק התחתון וגב כף הרגל, חוץ מהרווח הראשון בין הבהונות','Lower front of the leg and the top of the foot, except the first web space'),
    course:t('יורד במדור החיצוני של השוק ויוצא אל גב כף הרגל.','Runs down the outer compartment of the leg and out to the top of the foot.')},
  sural:{name:t('עצב הסורל','Sural nerve'),color:'#6d7f16',parent:'tibial',roots:null,muscles:[],
    skin:t('אחורי השוק בחלק התחתון והצד החיצוני של כף הרגל','Lower back of the leg and the outer side of the foot'),
    course:t('עצב תחושתי בלבד. נוצר מענפים של הטיביאלי ושל הפיבולרי המשותף ועובר מאחורי הקרסול החיצוני.','Sensory only. Formed by branches of the tibial and common fibular nerves; passes behind the outer ankle.')},
  femoral:{name:t('העצב הפמורלי','Femoral nerve'),color:'#a8541a',roots:'L2–L4',muscles:['quadriceps'],
    skin:t('קדמת הירך, ודרך הסאפנוס הצד הפנימי של השוק','Front of the thigh and, through the saphenous nerve, the inner leg'),
    course:t('נכנס לקדמת הירך מתחת לרצועת המפשעה.','Enters the front of the thigh under the inguinal ligament.')},
  saphenous:{name:t('עצב הסאפנוס','Saphenous nerve'),color:'#5b6b7c',parent:'femoral',roots:null,muscles:[],
    skin:t('הצד הפנימי של השוק ושל כף הרגל','Inner side of the leg and foot'),
    course:t('עצב תחושתי בלבד, ההמשך של הפמורלי לאורך הצד הפנימי של השוק.','Sensory only, the continuation of the femoral nerve along the inner leg.')}
};
// active: typical activity in percent of the gait cycle, heel contact = 0. Textbook approximation; varies with person and speed.
export const MUSCLES={
  quadriceps:{name:t('ארבע־ראשי','Quadriceps'),action:t('יישור הברך','Straightens the knee'),nerve:'femoral',active:[[0,31],[95,100]]},
  hamstrings:{name:t('שרירי הירך האחוריים','Hamstrings'),action:t('כיפוף הברך ובלימת השוק בסוף ההנפה','Bend the knee and brake the leg at the end of swing'),nerve:'sciatic',active:[[0,12],[87,100]]},
  tibialisAnterior:{name:t('טיביאליס קדמי','Tibialis anterior'),action:t('הרמת כף הרגל','Lifts the foot'),nerve:'deepFibular',active:[[0,12],[62,100]]},
  toeExtensors:{name:t('מיישרי הבהונות','Toe extensors'),action:t('הרמת הבהונות וכף הרגל','Lift the toes and foot'),nerve:'deepFibular',active:[[0,12],[62,100]]},
  fibularis:{name:t('פיבולריס ארוך וקצר','Fibularis longus and brevis'),action:t('הטיית כף הרגל החוצה','Turn the foot outward'),nerve:'superficialFibular',active:null},
  gastrocnemius:{name:t('התאומים (גסטרוקנמיוס)','Gastrocnemius'),action:t('הורדת כף הרגל ודחיפה מהקרקע','Points the foot down and pushes off'),nerve:'tibial',active:[[12,62]]},
  soleus:{name:t('הסוליה (סולאוס)','Soleus'),action:t('הורדת כף הרגל ובקרת השוק בעמידה','Points the foot down and controls the shank in stance'),nerve:'tibial',active:[[12,62]]},
  deepPosterior:{name:t('השרירים האחוריים העמוקים','Deep posterior muscles'),action:t('כיפוף הבהונות והטיית כף הרגל פנימה','Bend the toes and turn the foot inward'),nerve:'tibial',active:null},
  sole:{name:t('שרירי כף הרגל','Muscles of the sole'),action:t('תמיכה בקשת והזזת הבהונות','Support the arch and move the toes'),nerve:'tibial',active:null}
};
export const GAIT_PHASES=[ // swing sub-phases split evenly as an approximation; the source gives percentages up to 62
  [0,12,t('קליטת עומס','Loading response')],[12,31,t('אמצע עמידה','Midstance')],[31,50,t('סוף עמידה','Terminal stance')],[50,62,t('טרום הנפה','Preswing')],[62,75,t('תחילת הנפה','Initial swing')],[75,87,t('אמצע הנפה','Midswing')],[87,100,t('סוף הנפה','Terminal swing')]];
export const phaseAt=p=>GAIT_PHASES.find(([a,b])=>p>=a && p<b)||GAIT_PHASES.at(-1);
export const activeAt=p=>Object.keys(MUSCLES).filter(k=>MUSCLES[k].active?.some(([a,b])=>p>=a && (p<b || b===100)));
export const nervesOf=muscles=>[...new Set(muscles.map(m=>MUSCLES[m].nerve))];
export const branches=nerve=>Object.keys(NERVES).filter(k=>NERVES[k].parent===nerve);

// Structures outlined on the specimen picture. Coordinates are those of assets/shank.webp placed at (170, 0).
export const SPECIMEN=[
  {id:'gastrocnemius',muscle:'gastrocnemius',at:[350,300],d:'M262 0L470 0L497 100L500 300L487 420L440 540L395 640L330 665L275 620L240 500L218 380L225 200Z'},
  {id:'soleus',muscle:'soleus',at:[445,790],d:'M508 330L520 480L515 650L497 850L470 980L430 1100L395 1190L385 1080L380 960L368 830L375 720L400 640L450 540L490 430Z'},
  {id:'achilles',at:[345,1010],d:'M275 650L330 668L390 640L370 740L368 860L380 1000L390 1150L392 1300L372 1450L355 1530L328 1530L340 1400L345 1250L335 1050L312 850L290 740Z',name:t('גיד אכילס','Achilles tendon'),
    text:t('מחבר את התאומים ואת הסוליה לעצם העקב. מעביר את כוח הדחיפה מהקרקע.','Connects gastrocnemius and soleus to the heel bone and carries the push-off force.')},
  {id:'tibia',at:[610,800],d:'M545 0L750 0L725 130L700 400L672 650L650 900L635 1100L662 1290L645 1392L560 1370L470 1397L463 1310L510 1200L520 1000L530 700L548 450L530 120Z',name:t('עצם השוק (טיביה)','Tibia'),
    text:t('הזווית שהמערכת מודדת היא ההטיה של הקטע הזה מול האנך: 0° בעמידה, חיובי כשהקרסול מאחורי הברך.','The angle this system measures is the tilt of this segment from vertical: 0° when standing, positive with the ankle behind the knee.')},
  {id:'front',muscle:'tibialisAnterior',at:[688,560],d:'M712 230L724 330L700 520L690 700L672 950L655 1110L640 1095L652 920L674 690L700 450Z',
    text:t('בחתך הזה נראית רק רצועה דקה מהמדור הקדמי. השריר עצמו גדול יותר ונמצא מעט חיצונית לעצם.','This cut shows only a thin strip of the front compartment. The muscle itself is larger and lies slightly to the outer side of the bone.')},
  {id:'tibial',nerve:'tibial',at:[533,560],line:'M505 0C530 60 528 120 538 220C548 340 548 400 545 480C540 560 530 640 518 710C500 850 480 930 460 1020C445 1100 452 1200 445 1300C440 1380 428 1450 418 1510'},
  {id:'artery',at:[505,900],line:'M480 0C500 70 505 120 512 200C522 300 526 420 522 520C518 640 508 760 500 870C490 980 488 1080 495 1215',color:'#d93025',name:t('העורק הטיביאלי האחורי','Posterior tibial artery'),
    text:t('יורד לצד העצב הטיביאלי מאחורי עצם השוק.','Runs beside the tibial nerve behind the tibia.')},
  {id:'ankle',at:[565,1440],d:'M465 1400L560 1372L645 1394L690 1440L690 1510L650 1540L560 1500L455 1480L480 1430Z',name:t('מפרק הקרסול','Ankle joint'),
    text:t('כאן כף הרגל עולה ויורדת מול השוק. חיישן אחד על השוק לא מודד את הזווית הזו.','The foot moves up and down against the leg here. A single sensor on the shank does not measure this angle.')},
  {id:'heel',at:[455,1590],d:'M370 1520L470 1480L560 1520L640 1570L620 1620L500 1650L440 1700L370 1690L325 1590Z',name:t('עצם העקב','Heel bone'),
    text:t('המקום שאליו נתפס גיד אכילס, והנקודה הראשונה שפוגשת את הקרקע בהליכה רגילה.','Where the Achilles tendon attaches, and the first point to meet the ground in normal walking.')},
  {id:'fascia',at:[780,1690],d:'M450 1690L600 1660L750 1676L900 1705L1045 1738L1000 1750L850 1722L600 1692Z',name:t('הפאשיה הפלנטרית','Plantar fascia'),
    text:t('רצועה חזקה לאורך כף הרגל שתומכת בקשת.','A strong band along the sole that supports the arch.')}
];
