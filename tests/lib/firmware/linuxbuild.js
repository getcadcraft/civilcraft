/* SPDX-License-Identifier: Apache-2.0 */
/**
 * linuxbuild.js — recipes and configuration for an embedded Linux build system (0.12 EC.17.2; DOM-free, no imports).
 * It writes the FILES a person's own build system reads; it does not contain, download or run a build system. Two systems:
 *   yocto      a layer `meta-<name>` (layer.conf, an application recipe with a systemd unit or an init script, an image recipe) and a
 *              kas file that names the layers and the machine. Syntax from the BitBake user manual and the Yocto Project manuals.
 *   buildroot  an external tree (external.desc, external.mk, Config.in, a package with its .mk, a defconfig). Syntax from the Buildroot manual.
 * HONEST LIMIT: the generated files are checked here for syntax (assignments, shell function bodies with `sh -n`, the .mk parsed by GNU make
 * with a stand-in for Buildroot's package macro, the kas file as YAML) and the sample program is compiled with gcc. A build with the real
 * Yocto or Buildroot was NOT run on this computer: it needs gigabytes of downloads and hours. The release names, branch names and machine
 * names are the ones we know from the projects' documentation and must be checked against the release the person uses (a -HAND row).
 * Through CadCraft Studio the add-on runs the person's own `kas` or `make` (run.js linuxBuildSteps).
 *
 *   MACHINES, RELEASES, SYSTEMS
 *   linuxProject({ system, name, machine, release, init, packages, sshServer, license, program }) → { files: { path: text }, notes: [string keys], steps: 'what to run' }
 *   cleanName(s) → a safe lower-case id
 */
import { msg } from './messages.js';
export const SYSTEMS = Object.freeze(['yocto', 'buildroot']);
/** machine: Yocto MACHINE name, Buildroot arch lines. Names are those of the projects' reference machines; check them against your release. */
export const MACHINES = Object.freeze({
  qemuarm64: { get label() { return msg('firmware.say.linuxbuild.machine_qemu_arm_64_bit_no_hardware_'); }, arch: 'aarch64', yocto: 'qemuarm64', br: ['BR2_aarch64=y', 'BR2_cortex_a53=y'] },
  qemuarm: { get label() { return msg('firmware.say.linuxbuild.machine_qemu_arm_32_bit_no_hardware_'); }, arch: 'arm', yocto: 'qemuarm', br: ['BR2_arm=y', 'BR2_cortex_a9=y'] },
  qemux86_64: { get label() { return msg('firmware.say.linuxbuild.machine_qemu_pc_64_bit_no_hardware_n'); }, arch: 'x86_64', yocto: 'qemux86-64', br: ['BR2_x86_64=y'] },
  raspberrypi4_64: { get label() { return msg('firmware.say.linuxbuild.machine_raspberry_pi_4_64_bit_needs_'); }, arch: 'aarch64', yocto: 'raspberrypi4-64', br: ['BR2_aarch64=y', 'BR2_cortex_a72=y'], extraLayers: [{ name: 'meta-raspberrypi', url: 'https://git.yoctoproject.org/meta-raspberrypi' }] },
});
/** The Yocto release names (series) the generated layer says it works with; edit LAYERSERIES_COMPAT for another. Not checked by running a build. */
export const RELEASES = Object.freeze(['scarthgap', 'styhead', 'walnascar', 'kirkstone']);
export const cleanName = (s) => { const v = String(s || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').replace(/^[0-9-]+/, ''); return (v || 'app').slice(0, 30).replace(/-+$/, '') || 'app'; };
const upper = (n) => n.toUpperCase().replace(/-/g, '_');
const pkgList = (a) => (Array.isArray(a) ? a : []).map((x) => String(x).trim()).filter((x) => /^[a-z0-9][a-z0-9+._-]{0,60}$/.test(x));

/** The program the build compiles into the image: a small C program that reads /proc and prints; the person replaces it with their own source. */
export function sampleProgram(name) {
  return `/* ${name}: the sample application of the embedded Linux project made by the CadCraft Firmware add-on. Replace it with your own source. */
#include <stdio.h>
#include <string.h>

int main(void)
{
    char line[128];
    FILE *f = fopen("/proc/version", "r");
    if (f == NULL) {
        (void)puts("${name}: /proc is not mounted");
        return 1;
    }
    if (fgets(line, (int)sizeof line, f) != NULL) {
        (void)printf("${name} running on: %s", line);
    }
    (void)fclose(f);
    return 0;
}
`;
}

export function linuxProject({ system = 'yocto', name = 'app', machine = 'qemuarm64', release = 'scarthgap', init = 'systemd', packages = [], sshServer = true, license = 'CLOSED', program = null } = {}) {
  const n = cleanName(name), m = MACHINES[machine] || MACHINES.qemuarm64, src = program || sampleProgram(n);
  const files = {}, notes = ['firmware.linux.note.untested', 'firmware.linux.note.names'];
  const extra = pkgList(packages);
  if (system === 'buildroot') {
    const N = upper(n);
    files['external.desc'] = `name: ${N}\ndesc: ${n} external tree made by the CadCraft Firmware add-on\n`;
    files['external.mk'] = `include $(sort $(wildcard $(BR2_EXTERNAL_${N}_PATH)/package/*/*.mk))\n`;
    files['Config.in'] = `source "$BR2_EXTERNAL_${N}_PATH/package/${n}/Config.in"\n`;
    files[`package/${n}/Config.in`] = `config BR2_PACKAGE_${N}\n\tbool "${n}"\n\thelp\n\t  The ${n} application.\n`;   // i18n-ignore: file path or recipe text written to a file
    files[`package/${n}/${n}.mk`] = `################################################################################\n#\n# ${n}\n#\n################################################################################\n\n${N}_VERSION = 1.0\n${N}_SITE = $(BR2_EXTERNAL_${N}_PATH)/src/${n}\n${N}_SITE_METHOD = local\n\ndefine ${N}_BUILD_CMDS\n\t$(TARGET_CC) $(TARGET_CFLAGS) $(TARGET_LDFLAGS) $(@D)/${n}.c -o $(@D)/${n}\nendef\n\ndefine ${N}_INSTALL_TARGET_CMDS\n\t$(INSTALL) -D -m 0755 $(@D)/${n} $(TARGET_DIR)/usr/bin/${n}\nendef\n\n$(eval $(generic-package))\n`;   // i18n-ignore: file path or recipe text written to a file
    files[`src/${n}/${n}.c`] = src;   // i18n-ignore: file path or recipe text written to a file
    const lines = [...m.br, 'BR2_TOOLCHAIN_BUILDROOT_GLIBC=y', `BR2_TARGET_GENERIC_HOSTNAME="${n}"`, 'BR2_TARGET_ROOTFS_EXT2=y', 'BR2_TARGET_ROOTFS_EXT2_4=y', `BR2_PACKAGE_${N}=y`, ...(sshServer ? ['BR2_PACKAGE_DROPBEAR=y'] : [])];
    for (const p of extra) lines.push('BR2_PACKAGE_' + p.toUpperCase().replace(/[^A-Z0-9]/g, '_') + '=y');
    if (init === 'systemd') lines.push('BR2_INIT_SYSTEMD=y');
    files['configs/cadcraft_defconfig'] = lines.join('\n') + '\n';
    files['README.md'] = `# ${n} (Buildroot external tree)\n\nMade by the CadCraft Firmware add-on. The build was NOT run by us: check the architecture lines in configs/cadcraft_defconfig against your Buildroot release.\n\n    git clone https://gitlab.com/buildroot.org/buildroot.git buildroot\n    make -C buildroot BR2_EXTERNAL=.. cadcraft_defconfig\n    make -C buildroot\n\nThe image lands in buildroot/output/images.\n`;
    return { files, notes, steps: 'make -C buildroot BR2_EXTERNAL=.. cadcraft_defconfig && make -C buildroot' };
  }
  // ---------------------------------------------------------------------------------- Yocto
  const layer = 'meta-' + n, rel = RELEASES.includes(release) ? release : 'scarthgap';
  const sysd = init === 'systemd';
  files[`${layer}/conf/layer.conf`] = `# ${layer}: made by the CadCraft Firmware add-on.\nBBPATH .= ":\${LAYERDIR}"\nBBFILES += "\${LAYERDIR}/recipes-*/*/*.bb \${LAYERDIR}/recipes-*/*/*.bbappend"\nBBFILE_COLLECTIONS += "${n}"\nBBFILE_PATTERN_${n} = "^\${LAYERDIR}/"\nBBFILE_PRIORITY_${n} = "6"\nLAYERDEPENDS_${n} = "core"\nLAYERSERIES_COMPAT_${n} = "${rel}"\n`;   // i18n-ignore: file path or recipe text written to a file
  const unit = `${n}.service`;   // i18n-ignore: file path or recipe text written to a file
  files[`${layer}/recipes-app/${n}/${n}_1.0.bb`] = [   // i18n-ignore: file path or recipe text written to a file
    `SUMMARY = "The ${n} application"`,
    `DESCRIPTION = "A small program made by the CadCraft Firmware add-on. Replace its source with yours."`,
    `LICENSE = "${license === 'MIT' ? 'MIT' : 'CLOSED'}"`,
    ...(license === 'MIT' ? ['LIC_FILES_CHKSUM = "file://${COMMON_LICENSE_DIR}/MIT;md5=0835ade698e0bcf8506ecda2f7b4f302"'] : []),
    ``,
    `SRC_URI = "file://${n}.c${sysd ? ' file://' + unit : ''}"`,
    `S = "\${WORKDIR}"`,
    ``,
    ...(sysd ? [`inherit systemd`, `SYSTEMD_SERVICE:\${PN} = "${unit}"`, `SYSTEMD_AUTO_ENABLE = "enable"`, ``] : []),   // i18n-ignore: file path or recipe text written to a file
    `do_compile() {`,
    `    \${CC} \${CFLAGS} \${LDFLAGS} \${WORKDIR}/${n}.c -o \${B}/${n}`,
    `}`,
    ``,
    `do_install() {`,
    `    install -d \${D}\${bindir}`,
    `    install -m 0755 \${B}/${n} \${D}\${bindir}/${n}`,
    ...(sysd ? [`    install -d \${D}\${systemd_system_unitdir}`, `    install -m 0644 \${WORKDIR}/${unit} \${D}\${systemd_system_unitdir}/${unit}`] : []),
    `}`,
    ``,
    `FILES:\${PN} += "\${bindir}/${n}${sysd ? ' ${systemd_system_unitdir}/' + unit : ''}"`,
    ``,
  ].join('\n');
  files[`${layer}/recipes-app/${n}/files/${n}.c`] = src;   // i18n-ignore: file path or recipe text written to a file
  if (sysd) files[`${layer}/recipes-app/${n}/files/${unit}`] = `[Unit]\nDescription=${n}\nAfter=multi-user.target\n\n[Service]\nType=oneshot\nExecStart=/usr/bin/${n}\nRemainAfterExit=yes\n\n[Install]\nWantedBy=multi-user.target\n`;   // i18n-ignore: file path or recipe text written to a file
  files[`${layer}/recipes-core/images/${n}-image.bb`] = [   // i18n-ignore: file path or recipe text written to a file
    `SUMMARY = "Image with the ${n} application"`,
    `require recipes-core/images/core-image-minimal.bb`,   // i18n-ignore: file path or recipe text written to a file
    ``,
    `IMAGE_INSTALL:append = " ${[n, ...extra].join(' ')}"`,
    ...(sshServer ? [`IMAGE_FEATURES += "ssh-server-dropbear"`] : []),
    ...(sysd ? [`DISTRO_FEATURES:append = " systemd"`, `DISTRO_FEATURES_BACKFILL_CONSIDERED:append = " sysvinit"`, `VIRTUAL-RUNTIME_init_manager = "systemd"`] : []),
    ``,
  ].join('\n');
  const repos = [`  poky:\n    url: https://git.yoctoproject.org/poky\n    branch: ${rel}\n    layers:\n      meta:\n      meta-poky:\n      meta-yocto-bsp:`];
  for (const l of m.extraLayers || []) repos.push(`  ${l.name}:\n    url: ${l.url}\n    branch: ${rel}`);
  repos.push(`  ${layer}:\n    path: ./${layer}`);
  files['kas.yml'] = `# Build description for kas, made by the CadCraft Firmware add-on. Run: kas build kas.yml\nheader:\n  version: 14\nmachine: ${m.yocto}\ndistro: poky\ntarget: ${n}-image\nrepos:\n${repos.join('\n')}\nlocal_conf_header:\n  cadcraft: |\n    CONF_VERSION = "2"\n    INHERIT += "rm_work"\n`;
  files['README.md'] = `# ${n} (Yocto layer)\n\nMade by the CadCraft Firmware add-on. The build was NOT run by us: a Yocto build needs about 100 GB and hours, and the release (${rel}) and machine (${m.yocto}) names must be checked against the release you use.\n\n    pip install kas\n    kas build kas.yml\n\nThe image appears under build/tmp/deploy/images/${m.yocto}.\n`;
  return { files, notes, steps: 'kas build kas.yml' };   // i18n-ignore: file path or recipe text written to a file
}
