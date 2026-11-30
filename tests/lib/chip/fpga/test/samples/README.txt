Samples for bin/test-chip-fpga.mjs (0.12 EC.16). Two kinds, told apart by the file name:

recorded-*   Really recorded on the CadCraft server on 2026-11-24:
  recorded-git-status.txt       `git status --porcelain=v2 --branch` (git 2.34.1) in a scratch repository: one modified file, one
                                rename, one staged new file, one untracked file.
  recorded-yosys-ice40.log      Yosys 0.9 (git sha1 1979e0b): yosys -l … -p "synth_ice40 -top blink -json out/blink.json" blink.v  (0.5 s)
  recorded-yosys-ecp5-tail.log  the same design through synth_ecp5: the last 110 lines of its log
  recorded-yosys-error.log      Yosys 0.9 on a file with a syntax error

handwritten-*   NOT recordings. Written by hand in the shape of the messages those programs print, from memory of their public
  documentation and public logs. None of these programs is on our server or on the owner's workstation, so the readers of
  these logs were never checked against a real run. First line of each file says so again.
  handwritten-vivado.log, handwritten-vivado-timing.rpt, handwritten-vivado-utilization.rpt, handwritten-quartus.log,
  handwritten-nextpnr-ice40.log, handwritten-nextpnr-ecp5.log
