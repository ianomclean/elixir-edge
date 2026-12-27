Fix a bug: the Today screen's record is wrong on the days the clocks change.

The record should count battles since midnight UK time. At noon on Sunday 29 March 2026, when the clocks went forward, it
also counted battles from after 23:00 the evening before. At noon on Sunday 25 October 2026, when they went back, it left
out battles from the first hour of the day. Every other day is right.

Find the cause and fix it there. Add tests that would have caught it.
