// =====================================================================
//  IMU enclosure for SparkFun VR IMU Breakout - BNO086 (Qwiic), SEN-22857
//  TENS-IMU project.  OpenSCAD 2021+ source, all dimensions in mm.
//
//  Board data: SparkFun board-dimension drawing v10 + top/bottom photos
//  (docs.sparkfun.com/SparkFun_VR_IMU_Breakout_BNO086_QWIIC).
//  Coordinate system: PCB lower-left corner = (0,0), component side up,
//  oriented like SparkFun's top-view photo (Qwiic connectors at the two
//  short edges, the two mounting holes on the right side).
//
//  Fastening: 2x M3 heat-set inserts (3.8 mm hole) in the base + 2x M3x10 from the lid.
//  Assumes male 0.1" headers soldered pointing UP (component side), so
//  Dupont jumpers plug in from above through the lid slots.
//
//  PART = "assembly" | "base" | "lid"   (set from the command line: -D PART="base")
// =====================================================================

PART = "assembly";

/* ---------- print / fit parameters ---------- */
clr        = 0.30;   // gap PCB <-> inner wall (per side)
lid_fit    = 0.20;   // gap lid lip <-> inner wall
wall       = 2.0;    // side wall thickness
floor_t    = 2.0;    // floor thickness under the cavity
standoff   = 5.0;    // PCB bottom above floor (room for header solder tails + M3 insert)
above      = 3.3;    // lid underside above PCB top (Qwiic plug is 2.95 tall)
lid_t      = 2.0;    // lid plate thickness
lip_h      = 2.0;    // lid locating lip depth
engrave    = 0.6;    // depth of engraved text / symbols
txt_size   = 1.8;    // label font size (row pitch is 2.54)
font       = "DejaVu Sans:style=Bold";

/* ---------- leg mount parameters ---------- */
leg_radius   = 60;   // concave saddle radius (0 = flat bottom, no supports needed)
strap_w      = 25;   // velcro / elastic strap width
strap_t      = 3.2;  // slot width for the strap (strap thickness + play)
wing_bar     = 3.0;  // outer bar width of each strap wing
saddle_h     = 5.2;  // height of the saddle block under the floor

/* ---------- screws ---------- */
screw_d      = 3.0;  // M3 x 10 screws from the lid (board holes are ~3.3 mm)
screw_clear  = 3.4;  // clearance hole in the lid
insert_hole  = 3.8;  // hole for the M3 heat-set insert
insert_depth = 5.0;  // insert hole depth (insert up to ~4.5 mm long)
tip_depth    = 2.5;  // extra M3 clearance below the insert for the screw tip
head_d       = 5.8;  // counterbore for the M3 head in the lid
head_h       = 1.2;

/* ---------- fillets ---------- */
fr_inner     = 1.0;  // inside floor-to-wall fillet (also the cavity corner radius)
fr_boss      = 1.2;  // fillet at the base of the insert bosses / corner rests
fr_column    = 0.8;  // fillet where the lid clamp columns meet the lid
fr_edge      = 0.8;  // rounding of the lid top edge and base top edge
fr_wing      = 1.5;  // fillet where the strap wings meet the walls
fr_slot      = 0.6;  // rounding of the strap-slot edges (strap wear)

/* ---------- board data (SparkFun BNO086 Qwiic) ---------- */
pcb_w = 25.40;   // X
pcb_l = 30.48;   // Y
pcb_t = 1.60;
pitch = 2.54;
holes = [[23.0, 2.54], [23.0, 27.94]];   // mounting holes (right side)
led   = [17.9, 2.9];                     // PWR LED (lower right, near Qwiic)
qwiic_x = pcb_w/2;                       // both Qwiic connectors centred on X
qwiic_open_w = 8.0;                      // wall opening for JST-SH plug + cable

col_left  = 1.27;           // 8-pin column, left edge
col_right = pcb_w - 1.27;   // 8-pin column, right edge
col_uart  = col_right - 5.08; // 6-pin UART column (inner, right)
function row_y(i) = pcb_l/2 + (3.5 - i) * pitch;   // i = 0 at top (far from LED)

lbl_left  = ["PS0","PS1","GND","3V3","SDA","SCL","RST","INT"];
lbl_right = ["GND","3V3","SCK","SO","SI","CS","WAK","RST"];
lbl_uart  = ["GND","NC","3V3","RXI","TXO","GRN"];        // rows 1..6

/* ---------- derived ---------- */
in_x0 = -clr;            in_x1 = pcb_w + clr;
in_y0 = -clr;            in_y1 = pcb_l + clr;
out_x0 = in_x0 - wall;   out_x1 = in_x1 + wall;
out_y0 = in_y0 - wall;   out_y1 = in_y1 + wall;
pcb_z  = floor_t + standoff;           // PCB bottom
top_z  = pcb_z + pcb_t + above;        // base wall top = lid underside
wing   = strap_t + wing_bar + 1.5;     // wing reach beyond the wall
cx     = (out_x0 + out_x1)/2;
$fn = 48;

/* ===================================================================== */
// extrude a 2D shape with a concave fillet of radius R flaring out at its base
module fillet_extrude(h, R, n=8){
  linear_extrude(h) children();
  if (R > 0) for (k=[0:n-1]){
    z = (k+0.5)*R/n;
    o = R - sqrt(R*R - (R-z)*(R-z));
    translate([0,0,k*R/n]) linear_extrude(R/n+0.01) offset(r=o) children();
  }
}
// box with rounded vertical edges (r) and rounded top (rt) / bottom (rb) edges
module rbox(x0,y0,x1,y1,z0,z1,r,rt=0,rb=0){
  hull() for (x=[x0+r,x1-r], y=[y0+r,y1-r]) translate([x,y,0]){
    translate([0,0,z0+rb]) cylinder(r=r, h=z1-z0-rt-rb);
    if (rt>0) translate([0,0,z1-rt]) rotate_extrude() translate([r-rt,0]) circle(rt);
    if (rb>0) translate([0,0,z0+rb]) rotate_extrude() translate([r-rb,0]) circle(rb);
  }
}
// concave fillet strip running along Y (corner at x=0,z=0, material toward +x side = s)
module fillet_strip_y(len, r, s=1){
  scale([s,1,1]) difference(){
    translate([0,0,0]) cube([r, len, r]);
    translate([r,-1,r]) rotate([-90,0,0]) cylinder(r=r, h=len+2);
  }
}
module rounded_box(x0,y0,x1,y1,z0,z1,r=1.5){
  translate([0,0,z0]) linear_extrude(z1-z0)
    offset(r) offset(-r) translate([x0,y0]) square([x1-x0,y1-y0]);
}

module label2d(t, halign="left"){
  text(t, size=txt_size, font=font, halign=halign, valign="center");
}

// text engraved into a vertical wall. side: "L","R","F","B"
module wall_text(t, side, u, v, size=txt_size){
  // u = position along the wall, v = height (z) of text centre
  if (side=="L")      // face x = out_x0, text runs bottom->top
    multmatrix([[0,0,-1,out_x0+engrave],[0,1,0,u],[1,0,0,v],[0,0,0,1]])
      linear_extrude(engrave+1) text(t,size=size,font=font,halign="center",valign="center");
  if (side=="R")
    multmatrix([[0,0,1,out_x1-engrave],[0,-1,0,u],[1,0,0,v],[0,0,0,1]])
      linear_extrude(engrave+1) text(t,size=size,font=font,halign="center",valign="center");
  if (side=="F")      // face y = out_y0
    multmatrix([[1,0,0,u],[0,0,-1,out_y0+engrave],[0,1,0,v],[0,0,0,1]])
      linear_extrude(engrave+1) text(t,size=size,font=font,halign="center",valign="center");
  if (side=="B")      // face y = out_y1
    multmatrix([[-1,0,0,u],[0,0,1,out_y1-engrave],[0,1,0,v],[0,0,0,1]])
      linear_extrude(engrave+1) text(t,size=size,font=font,halign="center",valign="center");
}

/* ------------------------------ BASE ------------------------------ */
module saddle(){
  // block under the floor, with two strap wings
  difference(){
    rounded_box(out_x0-wing, out_y0+ (out_y1-out_y0-strap_w-6)/2,
                out_x1+wing, out_y1- (out_y1-out_y0-strap_w-6)/2,
                -saddle_h, 0.01, 2);
    // strap slots
    for (s=[-1,1]){
      sx = s<0 ? out_x0 - 1.5 - strap_t/2 : out_x1 + 1.5 + strap_t/2;
      translate([sx, cy(), -saddle_h-1]) linear_extrude(saddle_h+2)
        offset(r=fr_slot) offset(delta=-fr_slot) square([strap_t, strap_w+1], center=true);
      // rounded slot lips top and bottom (the strap folds over these edges)
      for (z=[-saddle_h, 0]) translate([sx, cy(), z]) hull(){
        linear_extrude(0.01) square([strap_t+2*fr_slot, strap_w+1+2*fr_slot], center=true);
        translate([0,0, z<0 ? fr_slot : -fr_slot]) linear_extrude(0.01) square([strap_t, strap_w+1], center=true);
      }
    }
    // concave underside for the leg
    if (leg_radius > 0)
      translate([cx, out_y0-10, -saddle_h + chord_sag() - leg_radius])
        rotate([-90,0,0]) cylinder(r=leg_radius, h=out_y1-out_y0+20, $fn=240);
  }
}
function cy() = (out_y0+out_y1)/2;
function chord_sag() = let(h=(out_x1-out_x0)/2+wing)
                       leg_radius - sqrt(leg_radius*leg_radius - h*h) + 0.0;

module base(){
  difference(){
    union(){
      rbox(out_x0,out_y0,out_x1,out_y1, 0, top_z, 2, fr_edge, 0);
      saddle();
      // fillets where the strap wings meet the side walls
      sy0 = out_y0 + (out_y1-out_y0-strap_w-6)/2 + 2;
      sl  = strap_w + 6 - 4;
      translate([out_x1, sy0, 0]) fillet_strip_y(sl, fr_wing, 1);
      translate([out_x0, sy0, 0]) fillet_strip_y(sl, fr_wing, -1);
    }
    // cavity with filleted floor edges and rounded corners
    hull() for (x=[in_x0+fr_inner, in_x1-fr_inner], y=[in_y0+fr_inner, in_y1-fr_inner]) {
      translate([x,y,floor_t+fr_inner]) sphere(r=fr_inner, $fn=24);
      translate([x,y,floor_t+fr_inner]) cylinder(r=fr_inner, h=top_z);
    }
    // Qwiic openings in both end walls (from just under PCB top to wall top)
    for (y=[out_y0-1, in_y1-1])
      translate([qwiic_x-qwiic_open_w/2, y, pcb_z+pcb_t-0.6]) cube([qwiic_open_w, wall+2, above+2]);
    // side labels: left column on the left wall, right 8-pin column on the right wall
    zt = pcb_z + pcb_t/2;
    for (i=[0:7]) wall_text(lbl_left[i],  "L", row_y(i), zt);
    for (i=[0:7]) wall_text(lbl_right[i], "R", row_y(i), zt);
    // end-wall labels next to the Qwiic openings
    for (sd=["F","B"]){
      wall_text("QWIIC", sd, sd=="F" ? qwiic_x-qwiic_open_w/2-5.2 : qwiic_x+qwiic_open_w/2+5.2, top_z/2+0.6, 1.9);
      wall_text("I2C",   sd, sd=="F" ? qwiic_x+qwiic_open_w/2+3.6 : qwiic_x-qwiic_open_w/2-3.6, top_z/2+0.6, 1.9);
    }
  }
  // M3 heat-set insert bosses at the mounting holes, merged into the corner walls.
  // The top 1.2 mm is slimmer (r 2.9) to clear the solder joints of the nearest header pins.
  for (h=holes) difference(){
    union(){
      translate([0,0,floor_t-0.01]) fillet_extrude(standoff-1.2+0.01, fr_boss) boss2d(h, 3.4);
      translate([0,0,pcb_z-1.2]) linear_extrude(1.2) boss2d(h, 2.9);
    }
    translate([h[0],h[1],pcb_z-insert_depth]) cylinder(d=insert_hole, h=insert_depth+1);
    translate([h[0],h[1],pcb_z-0.5]) cylinder(d1=insert_hole, d2=insert_hole+1.0, h=0.51); // lead-in chamfer
    translate([h[0],h[1],pcb_z-insert_depth-tip_depth]) cylinder(d=screw_d+0.2, h=tip_depth+0.1);
  }
  // corner rests on the left side (outside the header rows)
  for (y=[0.2, pcb_l-3.2]) translate([0,0,floor_t-0.01])
    fillet_extrude(standoff+0.01, fr_boss) translate([in_x0+0.3, y]) square([3.2, 3]);
}

// boss footprint: circle at the hole, hulled into the nearest wall corner
module boss2d(h, r){
  sy = h[1] < pcb_l/2 ? -1 : 1;
  intersection(){
    hull(){
      translate([h[0],h[1]]) circle(r=r);
      translate([h[0]-1.5, sy<0 ? in_y0-0.5 : h[1]]) square([in_x1+0.5-(h[0]-1.5), sy<0 ? h[1]-in_y0+0.5 : in_y1+0.5-h[1]]);
    }
    translate([in_x0, in_y0]) square([in_x1-in_x0, in_y1-in_y0]);
  }
}

/* ------------------------------ LID ------------------------------ */
module slot(x, i0, i1){
  y0 = row_y(i1) - pitch/2 - 0.35;
  y1 = row_y(i0) + pitch/2 + 0.35;
  translate([x-1.55, y0, top_z-lip_h-2]) cube([3.1, y1-y0, lip_h+lid_t+4]);
}

module axis_symbol(){
  // matches the silkscreen on the board: +Y up the board, +X to the left, Z out of the board
  ax = 8.2; ay = 27.4;  // origin of the symbol
  translate([ax,ay]){
    // Y arrow
    translate([-0.35,0]) square([0.7,3.6]);
    translate([0,4.4]) polygon([[-1.1,-1],[1.1,-1],[0,0.6]]);
    translate([1.0,3.6]) text("Y", size=1.7, font=font, valign="center");
    // X arrow (to the left)
    translate([-3.6,-0.35]) square([3.6,0.7]);
    translate([-4.4,0]) polygon([[1,-1.1],[1,1.1],[-0.6,0]]);
    translate([-4.6,1.7]) text("X", size=1.7, font=font, halign="center", valign="center");
    // Z out of the lid (dot in a circle)
    translate([2.6,-2.2]) difference(){ circle(d=2.6); circle(d=1.6); }
    translate([2.6,-2.2]) circle(d=0.7);
    translate([4.4,-2.2]) text("Z", size=1.7, font=font, valign="center");
  }
}

module lid_engravings(){
  // labels next to every header pin
  for (i=[0:7]) translate([col_left+2.15, row_y(i)]) label2d(lbl_left[i], "left");
  for (i=[1:6]) translate([col_uart-2.15, row_y(i)]) label2d(lbl_uart[i-1], "right");
  // right outer column: small tick marks (names are on the right wall)
  // LED + title
  translate([led[0], led[1]+2.2]) text("PWR", size=1.5, font=font, halign="center", valign="center");
  translate([5.6, 2.2]) text("BNO086", size=1.6, font=font, halign="center", valign="center");
  translate([col_uart-1.6, row_y(0)+1.4]) text("UART", size=1.5, font=font, halign="center", valign="center");
  axis_symbol();
}

module lid(){
  z0 = top_z;
  difference(){
    union(){
      rbox(out_x0,out_y0,out_x1,out_y1, z0, z0+lid_t, 2, fr_edge, 0);
      // locating lip only along the two short ends (the long sides carry header rows)
      for (y=[in_y0+lid_fit, in_y1-lid_fit-1.2]){
        for (xs=[[in_x0+lid_fit+3.6, qwiic_x-qwiic_open_w/2-0.5],
                 [qwiic_x+qwiic_open_w/2+0.5, in_x1-lid_fit-0.2]])
          translate([xs[0], y, z0-lip_h]) cube([xs[1]-xs[0], 1.2, lip_h+0.01]);
      }
      // clamp columns over the mounting holes (press the PCB onto the bosses)
      for (h=holes) translate([h[0],h[1],z0+0.01]) mirror([0,0,1])
        fillet_extrude(above-0.05+0.01, fr_column) circle(d=5.0);
    }
    // header slots: left 8, inner UART 6, right 8
    slot(col_left, 0, 7);
    slot(col_uart, 1, 6);
    slot(col_right, 0, 7);
    // LED window
    translate([led[0],led[1],z0-5]) cylinder(d=2.6, h=20);
    // screw holes + counterbores
    for (h=holes){
      translate([h[0],h[1],z0-10]) cylinder(d=screw_clear, h=20);
      translate([h[0],h[1],z0+lid_t-head_h]) cylinder(d=head_d, h=5);
    }
    // engraved labels on the top face
    translate([0,0,z0+lid_t-engrave]) linear_extrude(engrave+1) lid_engravings();
    // trim the clamp column where it would clip the board edge region outside the wall
  }
}

/* ------------------------------ PCB mock (preview only) ------------------------------ */
module pcb_mock(){
  color("red") translate([0,0,pcb_z]) difference(){
    cube([pcb_w,pcb_l,pcb_t]);
    for (h=holes) translate([h[0],h[1],-1]) cylinder(d=3.3,h=5);
  }
  color("dimgray") for (q=[[qwiic_x-3,0],[qwiic_x-3,pcb_l-4.3]])
    translate([q[0],q[1],pcb_z+pcb_t]) cube([6,4.3,2.95]);
  // headers
  for (c=[[col_left,0,7],[col_right,0,7],[col_uart,1,6]]) for (i=[c[1]:c[2]]){
    color("black") translate([c[0]-1.27,row_y(i)-1.27,pcb_z+pcb_t]) cube([2.54,2.54,2.5]);
    color("gold") translate([c[0]-0.32,row_y(i)-0.32,pcb_z-3]) cube([0.64,0.64,11.5+pcb_t]);
  }
  color("white") translate([led[0]-0.8,led[1]-0.4,pcb_z+pcb_t]) cube([1.6,0.8,0.6]);
}

/* ------------------------------ output ------------------------------ */
if (PART=="base") base();
else if (PART=="lid") translate([0,0,top_z+lid_t]) rotate([180,0,0]) translate([0,0,-0]) lid(); // print top-face down
else if (PART=="pcb") pcb_mock();
else if (PART=="exploded") { color("#2f6fb5") base(); translate([0,0,6]) pcb_mock(); translate([0,0,16]) color("#e8e8e8") lid(); }
else { color("#2f6fb5") base(); pcb_mock(); color("#e8e8e8") lid(); }
