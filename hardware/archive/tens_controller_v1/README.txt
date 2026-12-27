TENS controller board - KiCad project (rev 0.1, generated 2026-12-06)

Open tens_controller.kicad_pro in KiCad 7/8/9. Schematic: tens_controller.kicad_sch
(PDF copy: tens_controller_schematic.pdf). Connections are made with net labels.

Check before layout:
- U1-U4 use the KiCad symbol TLP222A-2 with value AQW212 (same DIP-8 pinout:
  1/3 LED anode, 2/4 LED cathode, 8-7 and 6-5 outputs). Verify against the AQW212 datasheet.
- J5/J6 = NUCLEO-F303K8 sockets CN3/CN4. Pin order follows UM1956; verify before ordering.
- TENS_VDD/TENS_GND and the pot pins on J3 depend on the measurements still to be made on the TENS.
- Footprints are assigned; run Tools > Update PCB from Schematic to start the layout.
