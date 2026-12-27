<div dir="rtl">

# מערכת TENS חכמה מבוססת IMU – פרויקט גמר

אבטיפוס לביש שמשנה את תדר הגירוי של מכשיר TENS מסחרי לפי זווית הרגל. חיישן תנועה BNO086 על השוק שולח זווית לבקר ESP32, והבקר "לוחץ" על כפתורי התדר של המכשיר דרך PhotoMOS. שליטה בעוצמה של שני הערוצים, דרך פוטנציומטר דיגיטלי, נכתבה ועדיין לא נבדקה על חומרה.

המטרה היא משוב תחושתי ולא הפעלת שרירים. יעילות המשוב עוד לא נבדקה בניסוי.

![מודל תלת-ממדי של כרטיס הבקרה, גרסה 3.2](hardware/pcb/tens_lilygo_v3_2/board_3d.png)

> **בטיחות:** אבטיפוס הנדסי לבדיקות שולחן בלבד, בלי אלקטרודות על אדם. שימוש בבני אדם מחייב סקירת בטיחות ואישורים מתאימים. אין לחבר USB וסוללה במקביל, ואין לחבר USB כשהאלקטרודות מחוברות.

## איך המערכת עובדת

</div>

```mermaid
flowchart LR
  BAT[9V battery] --> DC[5V converter] --> MCU[LILYGO T-Display ESP32]
  IMU[BNO086 IMU] -->|angle, ~100 Hz| MCU
  PC[PC dashboard / phone app] <-->|Bluetooth LE| MCU
  MCU --> OPTO[2x PhotoMOS] -->|frequency UP / DOWN| TENS[Commercial TENS]
  MCU -->|SPI| POT[Digital potentiometer] -->|intensity, 2 channels| TENS
```

<div dir="rtl">

## מה יש במאגר

| תיקייה | תוכן |
|---|---|
| [`software/tens-imu`](software/tens-imu) | קושחת הבקר (Arduino, ESP32) וממשק המחשב |
| [`software/gaitlab`](software/gaitlab) | **האפליקציה העדכנית לניסוי ההליכה**, GaitLab 2.5.0: הקלטה, ניתוח וידאו, סנכרון, Bland–Altman, דוחות והדמיה של המערכת |
| [`software/gait-recorder`](software/gait-recorder) | אפליקציית ההקלטה הראשונה, ש-GaitLab מחליפה. לעיון |
| [`software/motion-lab`](software/motion-lab) | אפליקציית הטלפון הקודמת, מ-21.12.2026 |
| [`hardware/pcb/tens_lilygo_v3_2`](hardware/pcb/tens_lilygo_v3_2) | **הכרטיס העדכני**, גרסה 3.2, מותאם לניסוי ההליכה: KiCad, קובצי ייצור ורשימות הזמנה ל-Mouser ול-DigiKey |
| [`hardware/pcb/viewer_3d`](hardware/pcb/viewer_3d) | תצוגה תלת-ממדית מפורקת בקובץ HTML אחד. מציגה את גרסה 3.1 |
| [`hardware/enclosure`](hardware/enclosure) | מארז מודפס לחיישן: STL ומקור OpenSCAD |
| [`hardware/archive`](hardware/archive) | גרסאות קודמות של הכרטיס, לעיון בלבד |
| [`presentations`](presentations) | מצגת הסבר הסכמה של גרסה 3.1, לפני השינויים של 3.2 |
| [`docs`](docs) | תיאור המערכת, יומן הפיתוח ופרוטוקול הניסוי |

## GaitLab

![מרכז הניסויים של GaitLab, עם נתוני הדגמה סינתטיים](docs/images/gaitlab/experiment_center.png)

כל הנתונים והדמות בצילומי המסך סינתטיים. שכבת האנטומיה היא המחשה כללית, מבוססת על תמונות שנוצרו בבינה מלאכותית, ואינה מתאימה לקביעת מקום לאלקטרודות.

### הדמיית המערכת

![הדמיית המערכת: רגל הולכת עם החיישן, הכרטיס, ה-TENS והאלקטרודות](docs/images/gaitlab/system_simulation.png)

מסך תלת-ממדי שמראה איך תנועת השוק הופכת לגירוי. **הגירוי מדומה:** הכול מחושב, ושום דבר לא נשלח לבקר או ל-TENS.

המסך מציע גם מיקום לאלקטרודות. הגובה בקדמת הירך, 10 ס"מ מעל הברך, נלקח ממחקר. **המיקום באחורי הירך והמרחק של 9 ס"מ בין האלקטרודות הם שיקול הנדסי, ולא נבדקו במחקר.** זו לא המלצה רפואית. המקורות והחישוב ב-[SYSTEM.md](software/gaitlab/docs/SYSTEM.md).

## מצב נוכחי (28.12.2026)

| חלק | מצב |
|---|---|
| קריאת זווית ושינוי תדר | הודגם בעבר כהוכחת עיקרון. התדר בפועל לא נמדד |
| שליטה בעוצמה (2× MCP4131) | הקושחה עוברת קומפילציה, לא נבדקה על חומרה |
| קושחה לכרטיס (`imu_bridge_v3_1`) | עוברת קומפילציה ובדיקות מדומות. הפינים זהים ב-3.1 וב-3.2, ומדידת הסוללה של 3.2 עוד לא נתמכת. לא נבדקה על חומרה |
| כרטיס 3.2 | תכנון גמור, ERC ו-DRC בלי שגיאות. לא יוצר ולא נבדק |
| מארז ה-IMU | קבצים מוכנים. ההתאמה לכרטיס החיישן דורשת הדפסת ניסיון |
| GaitLab 2.5.0 | 42 בדיקות אוטומטיות עוברות, ונבדקה במחשב עם חיישן ומצלמה מדומים. לא נוסתה עם טלפון, בקר או Drive אמיתיים |
| ניסוי ההליכה | טרם בוצע |

### שתי גרסאות קושחה

**בוחרים את הגרסה לפי החומרה. הפינים שונים, ואסור להחליף ביניהן:**

| תפקיד | אב-טיפוס: [`imu_bridge`](software/tens-imu/firmware/lilygo/imu_bridge) | כרטיס 3.1 או 3.2: [`imu_bridge_v3_1`](software/tens-imu/firmware/lilygo/imu_bridge_v3_1) |
|---|---|---|
| IMU | UART על GPIO33 | UART על GPIO37, או I2C על GPIO21 ו-22 |
| עוצמה | שני MCP4131 על GPIO22, 17, 13, 21, 37 | MCP4251 אחד על GPIO17, 13, 33, 32 |
| הפעלת 9V ל-TENS | לא קיימת | GPIO2, אחרי איפוס העוצמה |
| נתונים ב-Bluetooth | זוויות | זוויות ותאוצה. במצב I2C גם מהירות זוויתית |

## איך מתחילים

- **קושחה וממשק מחשב:** ההוראות ב-[README של התוכנה](software/tens-imu/README.md).
- **כרטיס:** פותחים את `tens_lilygo.kicad_pro` ב-KiCad 7 ומעלה. לפני הזמנה עוברים על "לבדוק לפני הזמנת הכרטיס" ב-[README של הכרטיס](hardware/pcb/tens_lilygo_v3_2/README.md).
- **ניסוי ההליכה:** [הפרוטוקול](docs/gait-experiment.md), ואחריו [GaitLab](software/gaitlab/README_app.md). ב-Windows מפעילים את `START-GaitLab.bat`. יש מצב הדגמה שעובד בלי חומרה.
- **הזמנת רכיבים:** [Mouser](hardware/pcb/tens_lilygo_v3_2/production/order_list.xlsx) או [DigiKey](hardware/pcb/tens_lilygo_v3_2/production/digikey_bom.xlsx). בקובץ של DigiKey חסר U1, הממיר ל-5V, ויש בו כמה רכיבים חלופיים.
- **מצגת (כרטיס 3.1):** [PDF](presentations/TENS_schematic_v3.1.pdf) או [PowerPoint](presentations/TENS_schematic_v3.1.pptx).

## מסמכים

- [יומן הפיתוח](docs/development-log.md): מה נבנה, מה נמדד ולמה התקבלה כל החלטה.
- [פרוטוקול ניסוי ההליכה](docs/gait-experiment.md)
- [תיאור המערכת מ-22.12.2026](docs/system-description-2026-12-22.md): דרישות, מיפויים ומשימות פתוחות. סעיפים 6 ו-7 בו מתארים את כרטיס Rev B מ-PCBKit, ולא את הכרטיס שכאן.
- [קישורים לדפי נתונים](software/tens-imu/datasheets/README.md)

## משימות פתוחות

- [ ] לבדוק את `imu_bridge_v3_1` על כרטיס 3.2 אמיתי, בלי TENS ואז עם עומס דמה.
- [ ] להוסיף לקושחה קריאה של מתח הסוללה ב-GPIO36.
- [ ] לבדוק על השולחן את כבל ה-IMU הארוך ב-I2C לפני הניסוי.
- [ ] להוסיף ל-GaitLab קליטה של תאוצה ומהירות זוויתית, לפי [פורמט הנתונים](software/tens-imu/firmware/lilygo/BLE_FORMAT.md).
- [ ] לבדוק את הפוטנציומטרים הדיגיטליים לבד, ואז מול עומס דמה.
- [ ] למדוד את המתח על רגלי גלגלות העוצמה בכל מצבי העבודה.
- [ ] לבדוק את הכיוון של SW1 במולטימטר לפני הלחמה.
- [ ] לאמת את התדר בפועל ואת ההשהיה מקצה לקצה באוסצילוסקופ.
- [ ] להקליט ניסיון ראשון ב-GaitLab עם הטלפון והבקר, לפי [TESTS.md](software/gaitlab/docs/TESTS.md), ואז לבצע את ניסוי ההליכה.
- [ ] לקבוע עם המנחים את ספי האיכות ב-GaitLab ולעבור איתם על התוכן האנטומי.
- [ ] לבחור את U1: ‏TSR 1-2450, או TSR 1.5-2450E שכבר בשימוש.

## קרדיטים

- השמות על הכרטיס: Omri Roni Weisz and Shaked Zur.
- מודל ה-LILYGO ב-`TENS2.3dshapes` מבוסס על [TTGO-T-Display של LilyGO](https://github.com/Xinyuan-LilyGO/TTGO-T-Display), ברישיון MIT, Copyright (c) 2020 Xinyuan-LilyGO.
- תמונות האנטומיה ב-GaitLab מבוססות על מאגר anatomy, ברישיון MIT, Copyright (c) 2026 Nyxera0x, whaleyxbt. [נוסח הרישיון](software/gaitlab/assets/LICENSE-anatomy.txt).
- זיהוי התנוחה ב-GaitLab: ‏MediaPipe Tasks Vision 0.10.21 והמודל Pose Landmarker של Google, ברישיון Apache 2.0. [נוסח הרישיון](software/gaitlab/vendor/mediapipe/LICENSE).
- הדמיית המערכת ב-GaitLab: ‏three.js ברישיון MIT ([נוסח](software/gaitlab/vendor/three/LICENSE.txt)), דמות מ-MakeHuman ברישיון CC0, ומודלים של רכיבים מספריית KiCad ברישיון CC BY-SA 4.0 עם החריג של KiCad. [פירוט המקורות](software/gaitlab/assets/LICENSE-system.txt).

</div>
