Public specimens for the conversion engine checks (CVT.1), from the engine corpus on ws11a (corpus/manifest.toml):
plane_front_blind.SLDPRT        CC0-1.0   a 20 x 10 x 10 mm block (2,000 mm3)
core_design_product.FCStd       CC0-1.0   five solid bodies

Solid Edge, Creo View and eDrawings (2026-12-07). Made-up test inputs from the engine's own source (cadcraft-convert, Apache-2.0, public
upstream project); none was saved by the program the format belongs to. No real public file of these three formats is in the corpus.
minimal.par                     crates/cvt-fuzz/seeds/solidedge_codec/minimal          no bodies, no faces
exact_cubes.pvz                 crates/cvt-fuzz/seeds/pvz_container/exact_cubes        two 10 mm cubes
assembly_pvs_0304.pvz           crates/cvt-fuzz/seeds/pvz_container/assembly_pvs_0304  no faces
xml_structure.pvz               crates/cvt-fuzz/seeds/pvz_container/xml_structure      no faces
synthetic_cube.eprt             crates/cvt-codec-edrawings/tests/golden/fixtures       one 10 mm cube
synthetic_assembly.easm         (same folder)                                          placed 10 mm cubes
synthetic_sw_assembly.easm      (same folder)                                          placed boxes
