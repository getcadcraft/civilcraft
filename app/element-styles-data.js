/* SPDX-License-Identifier: Apache-2.0 */
/**
 * element-styles-data.js — the long lists of the ready element standard (element-styles.js), from the requester's revised
 * workbook (s-3194, 2026-12-21): the point symbol style names, and the plan layer of each style that has one.
 * LAYERS: type → "name=layer;name=layer".
 */
export const POINT_SYMBOLS = (
  'Communication Booth;Communication Cabinet;Communication Guywire;Communication Junction Box;Communication Junction Box FO;Communication Manhole;' +
  'Communication Manhole Fiber Optics;Communication Marker Cable;Communication Marker Fiber Optics;Communication Pole;Communication Stub;Communication TV Antenna;' +
  'Communication TV Cable Cabinet;Communication TV Cable Junction Box;Communication TV Cable Manhole;Communication TV Cable Marker;Communication TV Cable Overhead;' +
  'Communication TV Cable Underground;Communication TV Cable Vault;Communication TV Satellite Dish;Communication TV Stub;Communication Vault;Communication Vault Fiber Optics;' +
  'Default;Electrical Cabinet;Electrical Cabinet Line;Electrical Cable;Electrical Cable Marker;Electrical Conductor Attach;Electrical Guy Wire Power;Electrical Junction Box;' +
  'Electrical Manhole;Electrical Meter;Electrical Power Pole;Electrical Power Pole w Lite;Electrical Power Pole w Lite Trans;Electrical Power Pole w Trans;Electrical Riser;' +
  'Electrical Stub;Electrical Tower;Electrical Transformer;Electrical Transformer Line;Electrical Transformer Pad;Electrical Transformer Tower;Electrical Vault;' +
  'Electrical Vehicle Charger;Feature line;Feature point;Geotech Monitoring Well;Geotech Test Hole;Geotech Test Pit;Guardrail End Anchor;Guardrail Guard Post;Irrigation Box;' +
  'Irrigation Cabinet;Irrigation Manhole;Irrigation Meter;Irrigation Pipe;Irrigation Pump;Irrigation Riser;Irrigation Siphon;Irrigation Sprinkler;Irrigation Valve;' +
  'Irrigation Vault;Landscape Bush;Landscape Bush Boundary;Landscape Coniferous Tree;Landscape Cultiv Boundary;Landscape Deciduous Tree;Landscape Embank Protector;' +
  'Landscape Misc;Landscape Stump;Landscape Tree;Landscape Tree Well;Lighting Area Light;Lighting Bollard;Lighting Junction Box;Lighting Light Other;Lighting Luminaire Pole;' +
  'Lighting Street Light;Lighting Vault;Misc Above Grnd Fuel Tank;Misc Bench;Misc Bike Rack;Misc Bollard;Misc Boulder;Misc Flag Pole;Misc Gas Pump;Misc Grave Marker;' +
  'Misc Guard Post;Misc Handrail;Misc Item;Misc Mailbox;Misc Manhole Type Unknown;Misc Newspaper Rack;Misc Parking Meter;Misc Pillar;Misc Speed Bump;Misc Stairs;' +
  'Misc Tie Down;Misc Tire Stop;Misc Underground Fuel Tank;Misc Unknown Utility Conduit;Misc Unknown Utility Exposed Pipe;Misc Unknown Utility Invert;' +
  'Misc Unknown Utility Junction Box;Misc Unknown Utility Manhole;Misc Unknown Utility Marker;Misc Unknown Utility Meter;Misc Unknown Utility Pole;Misc Unknown Utility Riser;' +
  'Misc Unknown Utility Stand Pipe;Misc Unknown Utility Testing Station;Misc Unknown Utility Valve;Misc Unknown Utility Vault;Misc Unknown Utility Vent;Monument Bench Mark;' +
  'Monument Cap Alloy;Monument Cap Brass;Monument Cap Plastic;Monument Check Shot;Monument Control Point;Monument Control Traverse;Monument GPS Con Pt;Monument Hub Tack;' +
  'Monument Lead Tack;Monument Misc;Monument Monument;Monument Monument POE;Monument Nail;Monument PC;Monument PI;Monument Pipe Iron;Monument PK;Monument PK Found;' +
  'Monument PT;Monument Rebar;Monument Rebar Five;Monument Rebar Four;Monument ROW Found;Monument Screw Brass;Monument Section Corner;Monument Section Qtr Corner;' +
  'Monument Section Six Corner;Monument Spike;Monument Stone Found;Monument Survey Line Twnshp Rng;Monument Survey Marker Misc;Natural Gas Air Vent;Natural Gas ETS;' +
  'Natural Gas Line High Pressure;Natural Gas Line Marker;Natural Gas Manhole;Natural Gas Meter;Natural Gas Misc;Natural Gas Propane Tank;Natural Gas Riser;Natural Gas Valve;' +
  'Natural Gas Vault;Petro Cathodic Protect PB;Petro Fill Cap;Petro Line Marker;Petro Meter;Petro Misc;Petro Pump;Petro Riser;Petro Testing Station;Petro Valve;Petro Vent;' +
  'Petro Warning Sign;Railroad Point of Frog;Railroad Protective Device;Railroad Sign;Railroad Signal;Railroad Signal Cabinet;Railroad Signal Gate;Railroad Switch;' +
  'Railroad Switch Line;Reference Confidence Pnt Graded;Reference Confidence Pnt Natural;Reference Confidence Pnt Rough;Reference Confidence Pnt Surface;' +
  'Reference Not in Surface;Reference See Notes;Reference See Notes w Line;Sanitary Sewer Cleanout;Sanitary Sewer Flowline;Sanitary Sewer Lift Station;Sanitary Sewer Manhole;' +
  'Sanitary Sewer Marker;Sanitary Sewer Misc;Sanitary Sewer Septic Tank;Sanitary Sewer Stub;Sanitary Sewer Vault;Storm Sewer Area Drain;Storm Sewer Catch Basin;' +
  'Storm Sewer Cleanout;Storm Sewer Curb Drain;Storm Sewer Downspout;Storm Sewer Drywell;Storm Sewer Field Inlet;Storm Sewer Inlet;Storm Sewer Manhole;Storm Sewer Marker;' +
  'Storm Sewer Roof Drain;Storm Sewer Stub;Storm Sewer Vault;Storm Sewer Vent;Storm Sewer Yard Drain;Structure High Water Mark;Structure Misc;Structure Siphon;' +
  'Traffic Control Delineator;Traffic Control Emer Veh Prmp Con;Traffic Control Emer Veh Prmp Det;Traffic Control Impact Attenuator;Traffic Control Junction Box;' +
  'Traffic Control Parking Meter;Traffic Marking Skip Wht Lane Buttons;Traffic Marking Solid Blue Symb Handicap;Traffic Marking Solid Wht Arw Lt Thru;' +
  'Traffic Marking Solid Wht Arw Lt Turn;Traffic Marking Solid Wht Arw Rt Lt Thru;Traffic Marking Solid Wht Arw Rt Lt Turn;Traffic Marking Solid Wht Arw Rt Thru;' +
  'Traffic Marking Solid Wht Arw Rt Turn;Traffic Marking Solid Wht Arw Thru;Traffic Marking Solid Wht Text HOV;Traffic Marking Solid Wht Text ONLY;' +
  'Traffic Marking Solid Wht Text RR;Traffic Marking Solid Wht Text SCHOOL;Traffic Marking Solid Wht Text STOP;Traffic Signal Conduit Elec;Traffic Signal Controller Cab;' +
  'Traffic Signal Junction Box;Traffic Signal Mast Arm Pole;Traffic Signal Pedestrian Signal;Traffic Signal Pedestrian Signal Pole;Traffic Signal Pole No Arm;' +
  'Traffic Signal Pole w Lumaire;Traffic Signal Traf Sig Misc;Traffic Signs Billboard;Traffic Signs Post;Traffic Signs Post Double;Traffic Signs Post Single;' +
  'Traffic Signs Shield Interstate;Traffic Signs Shield State Highway;Traffic Signs Shield US Highway;Water Dry Well;Water Fire Connect;Water Fire Hydrant;Water Line Marker;' +
  'Water Line Test Riser;Water Manhole;Water Marker;Water Meter;Water Pump;Water Spigot;Water Standpipe;Water Stub;Water Tank;Water Valve;Water Vault;Water Well;' +
  'Wetland Point'
).split(';');

export const LAYERS = {
  'Alignment curve data': 'Default=C-ALGN-LINE-CURV',
  'Alignment line': 
    'Alignment Blue=C-ALGN-BLUE;Alignment Cyan=C-ALGN-CYAN;Alignment Green=C-ALGN-GREN;Alignment Magenta=C-ALGN-MAGN;Alignment Ochre=C-ALGN-OCHR;' +
    'Alignment Orange=C-ALGN-ORNG;Alignment Red=C-ALGN-RED;Alignment Violet=C-ALGN-VIOL;Default=C-ALGN-LINE',
  'Alignment PC data': 'Default=C-ALGN-LINE-PNTS',
  'Alignment PC point': 'Default=C-ALGN-LINE-PNTS',
  'Alignment PI data': 'Default=C-ALGN-LINE-PNTS',
  'Alignment PI point': 'Default=C-ALGN-LINE-PNTS',
  'Alignment tangent line': 'Default=C-ALGN-LINE-TNLN',
  'Alignment POB data': 'Default=C-ALGN-LINE-PNTS',
  'Alignment POB point': 'Default=C-ALGN-LINE-PNTS',
  'Alignment POE data': 'Default=C-ALGN-LINE-PNTS',
  'Alignment POE point': 'Default=C-ALGN-LINE-PNTS',
  'Alignment PT data': 'Default=C-ALGN-LINE-PNTS',
  'Alignment PT point': 'Default=C-ALGN-LINE-PNTS',
  'Alignment station major tick': 'Default=C-ALGN-LINE-STAT',
  'Alignment station minor tick': 'Default=C-ALGN-LINE-STAT',
  'Alignment tangent data': 'Default=C-ALGN-LINE-TNTX',
  'Offset alignment': 
    'Default=C-ALGN-OFST-LINE;Pavement crown=C-PVMT-CRWN;Pavement edge=C-PVMT-EDGE;Pavement seam=C-PVMT-SEAM;Offset Alignment Blue=C-ALGN-OFST-BLUE;Offset Alignment Cyan=C-ALGN-OFST-CYAN;Offset Alignment Green=C-ALGN-OFST-GREN;' +
    'Offset Alignment Magenta=C-ALGN-OFST-MAGN;Offset Alignment Ochre=C-ALGN-OFST-OCHR;Offset Alignment Red=C-ALGN-OFST-RED;Offset Alignment Violet=C-ALGN-OFST-VIOL',
  'Curve returns':
    'Default=C-ALGN-CVRT;Curve Return Blue=C-ALGN-CVRT-BLUE;Curve Return Cyan=C-ALGN-CVRT-CYAN;Curve Return Green=C-ALGN-CVRT-GREN;Curve Return Magenta=C-ALGN-CVRT-MAGN;Curve Return Ochre=C-ALGN-CVRT-OCHR;Curve Return Orange=C-ALGN-CVRT-ORNG;Curve Return Red=C-ALGN-CVRT-RED;Curve Return Violet=C-ALGN-CVRT-VIOL;Pavement crown=C-PVMT-CRWN;Pavement edge=C-PVMT-EDGE;Pavement seam=C-PVMT-SEAM',
  'Cross section': 'Default=C-XSEC',
  'Cross section grid elevation': 'Default=C-XSEC-GRID-TEXT',
  'Cross section grid extra data': 'Default=C-XSEC-GRID-TEXT',
  'Cross section grid major': 'Default=C-XSEC-GRID-MAJR',
  'Cross section grid minor': 'Default=C-XSEC-GRID-MINR',
  'Cross section grid offset': 'Default=C-XSEC-GRID-TEXT',
  'Cross section grid tick': 'Default=C-XSEC-GRID-TEXT',
  'Cross section grid title': 'Default=C-XSEC-GRID-TEXT',
  'Cross section label cross slope': 'Default=C-XSEC-LABL',
  'Cross section label point': 'Default=C-XSEC-LABL',
  'Erosion Line': 'Silt fence=C-EROS-SILT;Fibre roll=C-EROS-FIBR;Diversion berm=C-EROS-DDAM;Limit of disturbance=C-EROS-LMTD',
  'Erosion Point': 'Inlet protection=C-EROS-PRCT;Stabilised entrance=C-EROS-ENTR;Check dam=C-EROS-CDAM;Sediment trap=C-EROS-SEDT;Concrete washout=C-EROS-CONW',
  'Erosion Area': 'Erosion matting=C-EROS-MATT;Seeding=C-EROS-SEED;Mulch=C-EROS-MLCH;Stockpile=C-EROS-STCK',
  'Linear feature': 
    'Approach edge=C-APPR-EDGE;Approach field=C-APPR-FELD;Approach rural=C-APPR-RURL;Approach urban=C-APPR-URBN;Barrier=C-BARR;Berm toe=C-BERM-TOES;' +
    'Berm top=C-BERM-TOPS;Boundary exterior=C-GRAD-EXTR-BNDY;Boundary interior=C-GRAD-INTR-BNDY;Breakline=C-GRAD-BRKL;Breakline hidden=C-GRAD-BRKL-HIDN;Canal=C-CANL;' +
    'Canal bottom=C-CANL-BOTM;Canal top=C-CANL-TOPS;Channel=C-CHAN;Channel bottom=C-CHAN-BOTM;Channel top=C-CHAN-TOPS;Concrete crown=C-CONC-CRWN;' +
    'Concrete edge=C-CONC-EDGE;Concrete breakline=C-CONC-BRKL;Curb flowline=C-CURB-FLOW;Curb lip of gutter=C-CURB-LIPG;Curb top back=C-CURB-TOPB;' +
    'Curb top face=C-CURB-TOPF;Ditch bottom=C-DTCH-BOTM;Ditch top=C-DTCH-BOTM;DNC=C-GRAD-DNC;Driveway edge=C-DRIV-EDGE;Gravel crown=C-GRAV-CRWN;' +
    'Gravel edge=C-GRAV-EDGE;Gravel breakline=C-GRAV-TOPS;Guardrail=C-GRAL;Guardrail rail face=C-GRAL-RAIL;Guardrail terminal face=C-GRAL-TERM;' +
    'Gutter flowline=C-GUTR-FLOW;Gutter lip=C-GUTR-LIPG;Null=C-MISC-NULL;Pad breakline=C-PAD-BRKL;Pad daylight=C-PAD-DAYL;Pad edge=C-PAD-EDGE;Path edge=C-PATH-EDGE;' +
    'Pavement breakline=C-PVMT-BKLN;Pavement crown=C-PVMT-CRWN;Pavement edge=C-PVMT-EDGE;Pavement lane=C-PVMT-LANE;Pond=C-POND;Pond bottom=C-POND-BOTM;' +
    'Pond top=C-POND-TOPS;Ramp edge=C-RAMP-EDGE;Road edge=C-ROAD-EDGE;Sidewalk back=C-WALK-BACK;Sidewalk face=C-WALK-FACE;Sidewalk ramp=C-WALK-RAMP;' +
    'Sidewalk stairs=C-WALK-STRS;Slope cut=C-SLOP-CUTS;Slope fill=C-SLOP-FILL;Slope hinge=C-SLOP-HNGE;Slope toe=C-SLOP-TOES;Slope top=C-SLOP-TOPS;' +
    'Subbase top=C-SUBS-SUBB;Subgrade=C-SUBS-SUBG;Trail edge=C-TRAL-EDGE;Transverse line=C-SURV-TRAV;Wall=C-WALL;Wall face=C-WALL-FACE',
  'Template feature': 
    'Approach edge=C-APPR-EDGE;Barrier bottom face=C-BARR-BOTM-FACE;Barrier mid face=C-BARR-FACE;Barrier top face=C-BARR-FACE;Base top=C-SUBS-BASE;' +
    'Base intercept=C-SUBS-BASE;Berm toe=C-BERM-TOES;Berm top=C-BERM-TOPS;Canal bottom=C-CANL-BOTM;Canal top=C-CANL-TOPS;Channel bottom=C-CHAN-BOTM;' +
    'Channel top=C-CHAN-TOPS;Concrete bottom=C-CONC-BOTM;Concrete crown=C-CONC-CRWN;Concrete edge=C-CONC-EDGE;Concrete top=C-CONC-TOPS;Curb bottom back=C-CURB-BOTM;' +
    'Curb bottom face=C-CURB-BOTM;Curb flowline=C-CURB-FLOW;Curb lip of gutter=C-CURB-LIPG;Curb top back=C-CURB-TOPB;Curb top face=C-CURB-TOPF;' +
    'Ditch bottom=C-DTCH-BOTM;Ditch top=C-DTCH-BOTM;DNC=C-GRAD-DNC;Gravel crown=C-GRAV-CRWN;Gravel edge=C-GRAV-EDGE;Gravel top=C-GRAV-TOPS;' +
    'Guardrail post face=C-GRAL-POST;Guardrail rail face=C-GRAL-RAIL;Guardrail terminal face=C-GRAL-TERM;Gutter flowline=C-GUTR-FLOW;Gutter lip=C-GUTR-LIPG;' +
    'Null=C-MISC-NULL;Path edge=C-PATH-EDGE;Pavement breakline=C-PVMT-BKLN;Pavement crown=C-PVMT-CRWN;Pavement edge=C-PVMT-EDGE;Pavement lane=C-PVMT-LANE;' +
    'Ramp edge=C-RAMP-EDGE;Road edge=C-ROAD-EDGE;Sidewalk back=C-WALK-BACK;Sidewalk face=C-WALK-FACE;Slope cut=C-SLOP-CUTS;Slope fill=C-SLOP-FILL;' +
    'Slope hinge=C-SLOP-HNGE;Slope toe=C-SLOP-TOES;Slope top=C-SLOP-TOPS;Subgrade=C-SUBS-SUBG;Trail edge=C-TRAL-EDGE;Wall back bottom=C-WALL-BACK-BOTM;' +
    'Wall back top=C-WALL-BACK-TOPW;Wall coping bottom=C-WALL-COPE-BOTM;Wall coping top=C-WALL-COPE-TOPW;Wall face bottom=C-WALL-FACE-BOTM;' +
    'Wall face grade line=C-WALL-FACE-GRAD;Wall face top=C-WALL-FACE-TOPW;Wall footing bottom=C-WALL-FOOT-BOTM;Wall footing top=C-WALL-FOOT-TOPF',
  'Template Component': 
    'Barrier block=C-MESH-BARR-BLCK;Barrier concrete=C-MESH-BARR-CONC;Barrier noisewall=C-MESH-BARR-NWAL;Base=C-MESH-BASE;Base type A=C-MESH-BASE-TYPA;' +
    'Base type B=C-MESH-BASE-TYPB;Base type C=C-MESH-BASE-TYPC;Binder course=C-MESH-BNDR;Cement stabilized soil=C-MESH-CSSL;Concrete=C-MESH-CONC;Curb=C-MESH-CURB;' +
    'Curb asphalt=C-MESH-CURB-ASPH;Curb concrete=C-MESH-CURB-CONC;Cut=C-MESH-CUTS;Default=C-MESH;DNC component=C-MESH-DNCC;Embankment borrow=C-MESH-EMBK-BORW;' +
    'Embankment fill=C-MESH-EMBK-FILL;Excavation=C-MESH-EXCV;Fill=C-MESH-FILL;Gutter concrete=C-MESH-GUTR;Null component=C-MESH-NULL;' +
    'Pavement filling=C-MESH-PVMT-FILL;Pavement milling=C-MESH-PVMT-MILL;Piles sheet=C-MESH-PILE;Removal base=C-MESH-RMVL-BASE;Removal pavement=C-MESH-RVML-PVMT;' +
    'Removal structure=C-MESH-RVML-STRC;Removal subbase=C-MESH-RVML-SUBB;Removal topsoil=C-MESH-RVML-SOIL;RipRap=C-MESH-RRAP;Rock cut=C-MESH-ROCK;' +
    'Sidewalk concrete=C-MESH-WALK-CONC;Sidewalk hma=C-MESH-WALK-ASPH;Slope armor=C-MESH-SLOP-ARMR;Slope paving=C-MESH-SLOP-PVMT;Structural backfill=C-MESH-STRC-BKFL;' +
    'Structural base=C-MESH-STRC-BASE;Structural concrete=C-MESH-STRC-CONC;Structural excavation=C-MESH-STRC-EXCV;Structural steel=C-MESH-STRC-STEL;' +
    'Subbase=C-MESH-SUBB;Subbase type A=C-MESH-SUBB-TYPA;Subbase type B=C-MESH-SUBB-TYPB;Subbase type C=C-MESH-SUBB-TYPC;Surface course=C-MESH-TOPC;' +
    'Surface course concrete=C-MESH-TOPC-CONC;Surface course hma=C-MESH-TOPC-ASPH;Unsuitable=C-MESH-UNST;Wall=C-MESH-WALL;Wall base=C-MESH-WALL-BASE;' +
    'Wall block=C-MESH-WALL-BLCK;Wall concrete=C-MESH-WALL-CONC;Wall coping=C-MESH-WALL-COPE;Wall footing=C-MESH-WALL-FOOT',
  'Pad top': 'Default=C-PAD;Pad=C-PAD;Top=C-PAD;Top gravel=C-PAD;Top pavement=C-PAD;Top concrete=C-PAD',
  'Pad daylight': 'Default=C-PAD-DAYL;Pad=C-PAD-DAYL;Daylight=C-PAD-DAYL;Daylight dashed=C-PAD-DAYL',
  'Pad wall': 'Wall=C-WALL',
  'Point description': 'Default=C-PNTS-DESC',
  'Point elevation': 'Default=C-PNTS-ELEV',
  'Point leader': 'Default=C-PNTS-DIMS',
  'Point name': 'Default=C-PNTS-NAME',
  'Point node': 'As-built point=C-PNTS-NODE;Boundary point=C-PNTS-NODE;Control point=C-PNTS-NODE;Default=C-PNTS-NODE;DNC point=C-PNTS-NODE;Survey point=C-PNTS-NODE',
  'Point symbol': 'Communication Booth=C-COMM-BOTH;Communication Cabinet=C-COMM-CABN;Communication Guywire=C-COMM-GUYW',
  'Profile curve data': 'Default=C-PROF-LINE-DATA',
  'Profile grid elevation': 'Default=C-PROF-GRID-DATA',
  'Profile grid extra data': 'Default=C-PROF-GRID-DATA',
  'Profile grid major': 'Default=C-PROF-GRID-MAJR',
  'Profile grid minor': 'Default=C-PROF-GRID-MINR',
  'Profile grid station': 'Default=C-PROF-GRID-STAT',
  'Profile grid tick': 'Default=C-PROF-GRID-TICK',
  'Profile line': 
    'Default=C-PROF-LINE;Profile Blue=C-PROF-BLUE;Profile Cyan=C-PROF-CYAN;Profile Green=C-PROF-GREN;Profile Magenta=C-PROF-MAGN;Profile Ochre=C-PROF-OCHR;' +
    'Profile Orange=C-PROF-ORNG;Profile Red=C-PROF-RED;Profile Violet=C-PROF-VIOL;Wall top=C-PROF-WALL-TOPW;Wall bottom=C-PROF-WALL-BOTM;Wall grade=C-PROF-WALL-GRAD;' +
    'Ditch right=C-PROF-DTCH-RGHT;Ditch left=C-PROF-DTCH-LEFT',
  'Profile tangent data': 'Default=C-PROF-LINE-DATA',
  'Profile VPC data': 'Default=C-PROF-LINE-DATA;Profile Blue=C-PROF-BLUE-DATA;Profile Cyan=C-PROF-CYAN-DATA;Profile Green=C-PROF-GREN-DATA;Profile Magenta=C-PROF-MAGN-DATA;Profile Ochre=C-PROF-OCHR-DATA;Profile Orange=C-PROF-ORNG-DATA;Profile Red=C-PROF-RED~-DATA;Profile Violet=C-PROF-VIOL-DATA',
  'Profile VPC point': 'Default=C-PROF-LINE-PNTS;Profile Blue=C-PROF-BLUE-PNTS;Profile Cyan=C-PROF-CYAN-PNTS;Profile Green=C-PROF-GREN-PNTS;Profile Magenta=C-PROF-MAGN-PNTS;Profile Ochre=C-PROF-OCHR-PNTS;Profile Orange=C-PROF-ORNG-PNTS;Profile Red=C-PROF-RED~-PNTS;Profile Violet=C-PROF-VIOL-PNTS',
  'Profile VPI data': 'Default=C-PROF-LINE-DATA;Profile Blue=C-PROF-BLUE-DATA;Profile Cyan=C-PROF-CYAN-DATA;Profile Green=C-PROF-GREN-DATA;Profile Magenta=C-PROF-MAGN-DATA;Profile Ochre=C-PROF-OCHR-DATA;Profile Orange=C-PROF-ORNG-DATA;Profile Red=C-PROF-RED~-DATA;Profile Violet=C-PROF-VIOL-DATA',
  'Profile VPI point': 'Default=C-PROF-LINE-PNTS;Profile Blue=C-PROF-BLUE-PNTS;Profile Cyan=C-PROF-CYAN-PNTS;Profile Green=C-PROF-GREN-PNTS;Profile Magenta=C-PROF-MAGN-PNTS;Profile Ochre=C-PROF-OCHR-PNTS;Profile Orange=C-PROF-ORNG-PNTS;Profile Red=C-PROF-RED~-PNTS;Profile Violet=C-PROF-VIOL-PNTS',
  'Profile tangent line': 'Default=C-PROF-TNGT-LINE',
  'Profile VPOB data': 'Default=C-PROF-LINE-DATA',
  'Profile VPOB point': 'Default=C-PROF-LINE-PNTS',
  'Profile VPOE data': 'Default=C-PROF-LINE-DATA',
  'Profile VPOE point': 'Default=C-PROF-LINE-PNTS',
  'Profile VPT data': 'Default=C-PROF-LINE-DATA;Profile Blue=C-PROF-BLUE-DATA;Profile Cyan=C-PROF-CYAN-DATA;Profile Green=C-PROF-GREN-DATA;Profile Magenta=C-PROF-MAGN-DATA;Profile Ochre=C-PROF-OCHR-DATA;Profile Orange=C-PROF-ORNG-DATA;Profile Red=C-PROF-RED~-DATA;Profile Violet=C-PROF-VIOL-DATA',
  'Profile VPT point': 'Default=C-PROF-LINE-PNTS;Profile Blue=C-PROF-BLUE-PNTS;Profile Cyan=C-PROF-CYAN-PNTS;Profile Green=C-PROF-GREN-PNTS;Profile Magenta=C-PROF-MAGN-PNTS;Profile Ochre=C-PROF-OCHR-PNTS;Profile Orange=C-PROF-ORNG-PNTS;Profile Red=C-PROF-RED~-PNTS;Profile Violet=C-PROF-VIOL-PNTS',
  'Surface boundary': 'Default=C-SURF-BNDY',
  'Surface breaklines': 'Default=C-SURF-BRKL',
  'Surface contour depression': 'Default=C-SURF-CONT-DEPR',
  'Surface contour major': 'Default=C-SURF-CONT-MAJR',
  'Surface contour minor': 'Default=C-SURF-CONT-MINR',
  'Surface contour supplementary': 'Default=C-SURF-CONT-SUPL',
  'Surface points': 'Default=C-SURF-PONTS',
  'Surface slope arrows': 'Default=C-SURF-SLOP',
  'Surface triangles': 'Default=C-SURF-TRIA;Surface A=C-SURF-TRIA-SRFA;Surface B=C-SURF-TRIA-SRFB;Surface C=C-SURF-TRIA-SRFC',
  'Terrain boundary': 'Default=C-TERR-BNDY',
  'Terrain breaklines': 'Default=C-TERR-BRKL',
  'Terrain contour depression': 'Default=C-TERR-CONT-DEPR',
  'Terrain contour major': 'Default=C-TERR-CONT-MAJR',
  'Terrain contour minor': 'Default=C-TERR-CONT-MINR',
  'Terrain contour supplementary': 'Default=C-TERR-CONT-SUPL',
  'Terrain points': 'Default=C-TERR-PONTS',
  'Terrain slope arrows': 'Default=C-TERR-SLOP',
  'Terrain triangles': 'Default=C-TERR-TRIA;Surface A=C-TERR-TRIA-SRFA;Surface B=C-TERR-TRIA-SRFB;Surface C=C-TERR-TRIA-SRFC',
  'Label point': 'Default=C-LABL-PNTS',
  'Label slope': 'Default=C-LABL-SLOP',
  'Label station offset': 'Default=C-LABL-PNTS',
  'Label element': 'Default=C-LABL-ELMT',
};
