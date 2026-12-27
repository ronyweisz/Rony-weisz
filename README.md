<div dir="rtl">

# מערכת TENS חכמה מבוססת IMU – פרויקט גמר

אבטיפוס לביש שמשנה את תדר הגירוי של מכשיר TENS מסחרי לפי זווית הרגל. חיישן תנועה BNO086 על השוק שולח זווית לבקר ESP32, והבקר "לוחץ" על כפתורי התדר של המכשיר דרך PhotoMOS. שליטה בעוצמה של שני הערוצים, דרך פוטנציומטר דיגיטלי, נכתבה ועדיין לא נבדקה על חומרה.

המטרה היא משוב תחושתי ולא הפעלת שרירים. יעילות המשוב עוד לא נבדקה בניסוי.

![מודל תלת-ממדי של כרטיס הבקרה, גרסה 3.1](hardware/pcb/tens_lilygo_v3_1/board_3d.png)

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
| [`software/gait-recorder`](software/gait-recorder) | אפליקציית הטלפון לניסוי ההליכה: וידאו וחיישן בהקלטה אחת |
| [`software/motion-lab`](software/motion-lab) | אפליקציית הטלפון הקודמת, מ-21.12.2026 |
| [`hardware/pcb/tens_lilygo_v3_1`](hardware/pcb/tens_lilygo_v3_1) | **הכרטיס העדכני**, גרסה 3.1: KiCad, קובצי ייצור ורשימת הזמנה |
| [`hardware/pcb/viewer_3d`](hardware/pcb/viewer_3d) | תצוגה תלת-ממדית מפורקת של הכרטיס, בקובץ HTML אחד |
| [`hardware/enclosure`](hardware/enclosure) | מארז מודפס לחיישן: STL ומקור OpenSCAD |
| [`hardware/archive`](hardware/archive) | גרסאות קודמות של הכרטיס, לעיון בלבד |
| [`presentations`](presentations) | מצגת הסבר הסכמה, גרסה 3.1 |
| [`docs`](docs) | תיאור המערכת, יומן הפיתוח ופרוטוקול הניסוי |

## מצב נוכחי (27.12.2026)

| חלק | מצב |
|---|---|
| קריאת זווית ושינוי תדר | הודגם בעבר כהוכחת עיקרון. התדר בפועל לא נמדד |
| שליטה בעוצמה (2× MCP4131) | הקושחה עוברת קומפילציה, לא נבדקה על חומרה |
| כרטיס 3.1 | תכנון גמור, ERC ו-DRC בלי שגיאות. לא יוצר ולא נבדק |
| מארז ה-IMU | קבצים מוכנים. ההתאמה לכרטיס החיישן דורשת הדפסת ניסיון |
| אפליקציית ההקלטה | נבדקה במחשב עם חיישן ומצלמה מדומים. לא נבדקה בטלפון או מול הבקר |
| ניסוי ההליכה | טרם בוצע |

### הקושחה לא מתאימה עדיין לכרטיס 3.1

הקושחה כאן נכתבה לחיווט הקודם. **אין לצרוב אותה לבקר שמורכב על כרטיס 3.1 לפני עדכון:**

| תפקיד | בקושחה | בכרטיס 3.1 |
|---|---|---|
| IMU | UART על GPIO33 | I2C על GPIO21 ו-22, או UART על GPIO37 |
| עוצמה | שני MCP4131 על GPIO22, 17, 13, 21, 37 | MCP4251 אחד על GPIO17, 13, 33, 32 |
| הפעלת 9V ל-TENS | לא קיימת | GPIO2 |

## איך מתחילים

- **קושחה וממשק מחשב:** ההוראות ב-[README של התוכנה](software/tens-imu/README.md).
- **כרטיס:** פותחים את `tens_lilygo.kicad_pro` ב-KiCad 7 ומעלה. לפני הזמנה עוברים על "לבדוק לפני הזמנת הכרטיס" ב-[README של הכרטיס](hardware/pcb/tens_lilygo_v3_1/README.md).
- **ניסוי ההליכה:** [הפרוטוקול](docs/gait-experiment.md), ואחריו [הוראות האפליקציה](software/gait-recorder/README.md).
- **מצגת:** [PDF](presentations/TENS_schematic_v3.1.pdf) או [PowerPoint](presentations/TENS_schematic_v3.1.pptx).

## מסמכים

- [יומן הפיתוח](docs/development-log.md): מה נבנה, מה נמדד ולמה התקבלה כל החלטה.
- [פרוטוקול ניסוי ההליכה](docs/gait-experiment.md)
- [תיאור המערכת מ-22.12.2026](docs/system-description-2026-12-22.md): דרישות, מיפויים ומשימות פתוחות. סעיפים 6 ו-7 בו מתארים את כרטיס Rev B מ-PCBKit, ולא את כרטיס 3.1 שכאן.
- [קישורים לדפי נתונים](software/tens-imu/datasheets/README.md)

## משימות פתוחות

- [ ] להתאים את הקושחה לכרטיס 3.1.
- [ ] לבדוק את הפוטנציומטרים הדיגיטליים לבד, ואז מול עומס דמה.
- [ ] למדוד את המתח על רגלי גלגלות העוצמה בכל מצבי העבודה.
- [ ] לבדוק את הכיוון של SW1 במולטימטר לפני הלחמה.
- [ ] לאמת את התדר בפועל ואת ההשהיה מקצה לקצה באוסצילוסקופ.
- [ ] להקליט ניסיון ראשון באפליקציה עם הטלפון והבקר, ואז לבצע את ניסוי ההליכה.

## קרדיטים

- השמות על הכרטיס: Omri Roni Weisz and Shaked Zur.
- מודל ה-LILYGO ב-`TENS2.3dshapes` מבוסס על [TTGO-T-Display של LilyGO](https://github.com/Xinyuan-LilyGO/TTGO-T-Display), ברישיון MIT, Copyright (c) 2020 Xinyuan-LilyGO.

</div>
