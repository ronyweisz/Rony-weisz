# בדיקות קושחה במחשב

הבדיקות רצות בלי בקר ובלי חיישן:

```
g++ -std=c++17 -Ifake_arduino imu_frames_test.cpp -o imu_frames_test && ./imu_frames_test
g++ -std=c++17 -Ifake_arduino intensity_pot_test.cpp -o intensity_pot_test && ./intensity_pot_test
```

- `imu_frames_test.cpp`: פענוח דוגמת החבילה מדף הנתונים של BNO08X, דחיית checksum שגוי, מבנה שתי הודעות ה-BLE וחישוב הזוויות למצב I2C.
- `intensity_pot_test.cpp`: מול MCP4251 מדומה. ‏GPIO2 עולה רק אחרי ששני הערוצים ב-0, ויורד בתקלת קריאה חוזרת.
