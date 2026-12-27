#pragma once
// Only what intensity_pot.h needs, for tests on a computer.
#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <cstdio>
using std::min;
constexpr int LOW = 0, HIGH = 1, OUTPUT = 3;
extern int pins[40];
extern uint32_t fakeMs;
void digitalWrite(int pin, int level);
inline void pinMode(int, int) {}
inline uint32_t millis() { return fakeMs; }
struct FakeSerial {
  void print(const char *text) { printf("%s", text); }
  void println(const char *text) { printf("%s\n", text); }
  template <class... A> void printf(const char *format, A... a) { ::printf(format, a...); }
};
extern FakeSerial Serial;
