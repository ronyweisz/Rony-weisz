# מבנה הקבצים

הטבלאות הן CSV בקידוד UTF-8, מופרדות בפסיקים, עם נקודה עשרונית. תא ריק פירושו שאין ערך. זמנים במילישניות, זוויות במעלות.

## Raw – כמו שהוקלט, לא משתנה

באפליקציה עצמה השמות הם `<מזהה>.mp4`, `<מזהה>_imu.csv`, `<מזהה>_frames.csv`, `<מזהה>_info.json`, כמו באפליקציה הקודמת.

**IMU.csv** – שורה לכל דגימה, כ־100 בשנייה.

| עמודה | משמעות |
|---|---|
| `t_ms` | זמן מתחילת ההקלטה, משעון הבקר שהותאם לשעון המכשיר |
| `arrival_ms` | מתי הדגימה הגיעה ב־Bluetooth |
| `device_ms` | שעון הבקר |
| `packet_index` | מונה 0–255, לאיתור דגימות חסרות |
| `shank_deg` | זווית השוק. ריק בלי כיול |
| `yaw_deg`, `pitch_deg`, `roll_deg` | הזוויות מהחיישן |
| `missing_total`, `uart_errors_total` | מונים של הבקר |

**Frames.csv** – שורה לכל פריים. `frame` מתחיל ב־0 ותואם את סדר הקריאה ב־OpenCV. `video_ms` הוא הזמן בתוך הווידאו, ו־`t_ms` על אותו ציר כמו ה־IMU. שאר העמודות הן ערכי החיישן באותו רגע, לפני תיקון ההיסט.

**Info.json** – כל פרטי ההקלטה: נבדק, פרוטוקול מלא עם גרסתו, כיול (`still`, `axis`), קצבים, שלבים (`phases`), אירועים, הערות ואזהרות.

## Processed – מחושב, אפשר ליצור מחדש

**Pose.csv** – `frame, video_ms, t_ms`, ואז לכל רגל (`L`, `R`) ונקודה (`hip`, `knee`, `ankle`, `heel`, `toe`): `_x`, `_y` כחלק מרוחב וגובה התמונה (0 עד 1), ו־`_conf`. בסוף: `edited` (תוקן ידנית), `shank_raw_deg` (מול האנך), `shank_deg` (אחרי הפחתת העמידה), `valid`, `reject_reason` (`confidence`, `length`, `jump`, `time`).

אפשר לייבא קובץ כזה מ־YOLO או OpenCV. חובה: `frame` ועמודות הברך והקרסול של רגל אחת, למשל `R_knee_x, R_knee_y, R_knee_conf, R_ankle_x, …`.

**Synchronized.csv** – `t_ms` המקורי, `t_corrected_ms` אחרי תיקון היסט וסחיפה, `shank_deg`, `angular_velocity_deg_s`, `phase`.

**Validation.csv** – רק הזוגות שנכנסו לסטטיסטיקה: `frame, t_ms, imu_deg, video_deg, error_deg` (IMU פחות וידאו).

**Anatomy_Map.mp4** – הסרטון הממופה: אותה הליכה עם שכבת אנטומיה ועצבים על הרגל, עד 30 פריימים בשנייה, ומקרא בפס נפרד ליד התמונה. נוצר מהמקור, והמקור (`Raw/Video`) לא משתנה. נועד לצפייה ולהצגה ולא למדידה. נכלל רק אם נוצר מהניתוח הנוכחי.

## Metadata.json

`ids`, `raw` (כל Info.json), `processed` (הגדרות עיבוד, מודל, סנכרון, חלונות), `results` (הסכמה, איכות, מדדי הליכה), `review` (החלטה וסיבה), `anatomy_video` (איך נוצר הסרטון הממופה), `change_log` (כל תיקון, עם ערך לפני ואחרי), `synthetic`.

## פתיחה ב־Python

```python
import pandas as pd, cv2
v = pd.read_csv("Processed/Validation.csv")
e = v.imu_deg - v.video_deg
print("bias", e.mean(), "LoA", e.mean() - 1.96*e.std(), e.mean() + 1.96*e.std())
pose = pd.read_csv("Processed/Pose.csv")
cap = cv2.VideoCapture("Raw/Video.mp4")
ok, img = cap.read()                      # frame 0
h, w = img.shape[:2]
knee = (int(pose.R_knee_x[0]*w), int(pose.R_knee_y[0]*h))
```

## פתיחה ב־MATLAB

```matlab
v = readtable('Processed/Validation.csv');
e = v.imu_deg - v.video_deg;
plot((v.imu_deg+v.video_deg)/2, e, '.'); yline(mean(e)); yline(mean(e)+[-1.96 1.96]*std(e),'--');
m = jsondecode(fileread('Metadata.json'));
```

## ייצוא מהאפליקציה

ZIP מלא (מבנה התיקיות של הדרייב, ניתן לייבוא חזרה), PDF, Excel, CSV, JSON, גרפים PNG. כשנבחרו כמה ניסויים, ה־CSV וה־Excel הם שורה לכל ניסוי.
