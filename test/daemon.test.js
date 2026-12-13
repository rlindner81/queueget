import { describe, expect, test, vi } from "vitest";
import { _parsePid, _kill, _isStopCommand } from "../bin/daemon.js";

describe("daemon helpers", () => {
  describe("_parsePid", () => {
    test("parses positive integer PIDs", () => {
      expect(_parsePid("1234")).toBe(1234);
      expect(_parsePid("  42\n")).toBe(42);
    });

    test.each(["0", "-1", "-42", "12.34", "123; rm -rf /", "", "abc", "Infinity"])(
      "rejects invalid PID %p",
      (input) => {
        expect(_parsePid(input)).toBeNull();
      },
    );
  });

  describe("_kill", () => {
    test("calls process.kill only for valid positive integer PIDs", () => {
      const killSpy = vi.spyOn(process, "kill").mockImplementation(() => true);
      try {
        _kill(12345);
        expect(killSpy).toHaveBeenCalledTimes(1);
        expect(killSpy).toHaveBeenCalledWith(12345);

        killSpy.mockClear();
        for (const badPid of [0, -1, -100, 1.5, NaN, Infinity, null, undefined, "123"]) {
          _kill(badPid);
        }
        expect(killSpy).not.toHaveBeenCalled();
      } finally {
        killSpy.mockRestore();
      }
    });
  });

  describe("_isStopCommand", () => {
    test("matches exact stop and kill commands case-insensitively", () => {
      expect(_isStopCommand("stop")).toBe(true);
      expect(_isStopCommand("STOP")).toBe(true);
      expect(_isStopCommand("kill")).toBe(true);
      expect(_isStopCommand("Kill")).toBe(true);
    });

    test.each([undefined, "", "--stop", "--queue=stop.txt", "stopping", "killall"])(
      "does not match non-command %p",
      (cmd) => {
        expect(_isStopCommand(cmd)).toBe(false);
      },
    );
  });
});
