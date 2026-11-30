/* SPDX-License-Identifier: Apache-2.0 */
/**
 * templates.js — project starts for two real-time systems, FreeRTOS and Zephyr (0.12 EC.17; DOM-free, no imports).
 * Every file is generated from OUR OWN templates below. No kernel code is included or downloaded: the README of each start says where
 * the person gets the kernel, under the kernel's own licence. The kernel function, macro and file names used here are the kernels'
 * public interface as their own documentation gives it (FreeRTOS: freertos.org API reference and the kernel's `include/` and
 * `portable/GCC/` folder names; Zephyr: docs.zephyrproject.org kernel services and application development). HONEST LIMIT: we have
 * NOT built these starts against the real kernels (no Arm compiler on our server). bin/test-firmware.mjs proves only that the C files
 * are valid C against stub declarations we wrote ourselves, and that our own parser and checks read them.
 *
 *   RTOS            ['freertos', 'zephyr']
 *   CORES           { 'cortex-m0': { cpu, fpu, port }, … }       -mcpu flags and the FreeRTOS port folder for each
 *   projectStart({ rtos, name, core, flashOrigin, flashSize, ramOrigin, ramSize, board, pipeline, tasks }) → { files: { path: text }, notes: [keys], problems: [{ field, why }] }
 *   pipelineFile({ rtos, pipeline, name, board }) → { path, text }      'github' (a workflow YAML) or 'gitlab'
 *   linkerScript({ flashOrigin, flashSize, ramOrigin, ramSize })         sizes in bytes
 */

export const RTOS = Object.freeze(['freertos', 'zephyr']);
export const PIPELINES = Object.freeze(['github', 'gitlab']);
export const CORES = Object.freeze({
  'cortex-m0': { cpu: 'cortex-m0', fpu: '', port: 'ARM_CM0' },
  'cortex-m0plus': { cpu: 'cortex-m0plus', fpu: '', port: 'ARM_CM0' },
  'cortex-m3': { cpu: 'cortex-m3', fpu: '', port: 'ARM_CM3' },
  'cortex-m4': { cpu: 'cortex-m4', fpu: '', port: 'ARM_CM3' },
  'cortex-m4f': { cpu: 'cortex-m4', fpu: '-mfpu=fpv4-sp-d16 -mfloat-abi=hard', port: 'ARM_CM4F' },
  'cortex-m7': { cpu: 'cortex-m7', fpu: '-mfpu=fpv5-d16 -mfloat-abi=hard', port: 'ARM_CM7/r0p1' },
});
export const DEFAULTS = Object.freeze({ rtos: 'freertos', name: 'blinky', core: 'cortex-m4f', flashOrigin: 0x08000000, flashSize: 512 * 1024, ramOrigin: 0x20000000, ramSize: 128 * 1024, board: 'nucleo_f401re', pipeline: 'github' });

const hx = (n) => '0x' + (Number(n) >>> 0).toString(16).toUpperCase().padStart(8, '0');
const safeName = (s) => (String(s || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'firmware');

export function linkerScript({ flashOrigin, flashSize, ramOrigin, ramSize }) {
  return `/* Linker script made by the CadCraft Firmware add-on from YOUR figures. Check them against the chip's data sheet. */
ENTRY(Reset_Handler)

MEMORY
{
  FLASH (rx)  : ORIGIN = ${hx(flashOrigin)}, LENGTH = ${Math.round(flashSize)}
  RAM   (rwx) : ORIGIN = ${hx(ramOrigin)}, LENGTH = ${Math.round(ramSize)}
}

_estack = ORIGIN(RAM) + LENGTH(RAM);

SECTIONS
{
  .isr_vector : { KEEP(*(.isr_vector)) . = ALIGN(4); } > FLASH
  .text       : { *(.text*) *(.rodata*) . = ALIGN(4); _etext = .; } > FLASH
  _sidata = LOADADDR(.data);
  .data       : { _sdata = .; *(.data*) . = ALIGN(4); _edata = .; } > RAM AT > FLASH
  .bss (NOLOAD) : { _sbss = .; *(.bss*) *(COMMON) . = ALIGN(4); _ebss = .; } > RAM
  /DISCARD/   : { *(.ARM.exidx*) *(.note*) }
}
`;
}

const STARTUP = `/* Start-up code made by the CadCraft Firmware add-on. It holds only the vectors every Cortex-M core has; add your chip's
   interrupt vectors after them, in the order its reference manual gives. */
#include <stdint.h>

extern uint32_t _estack;
extern uint32_t _sidata;
extern uint32_t _sdata;
extern uint32_t _edata;
extern uint32_t _sbss;
extern uint32_t _ebss;

extern int main(void);
void Reset_Handler(void);
void Default_Handler(void);

void NMI_Handler(void) __attribute__((weak, alias("Default_Handler")));
void HardFault_Handler(void) __attribute__((weak, alias("Default_Handler")));
void SVC_Handler(void) __attribute__((weak, alias("Default_Handler")));
void PendSV_Handler(void) __attribute__((weak, alias("Default_Handler")));
void SysTick_Handler(void) __attribute__((weak, alias("Default_Handler")));

typedef void (*vector_t)(void);

__attribute__((section(".isr_vector"), used))
const vector_t vector_table[16] = {
    (vector_t)&_estack,
    Reset_Handler,
    NMI_Handler,
    HardFault_Handler,
    0, 0, 0, 0, 0, 0, 0,
    SVC_Handler,
    0, 0,
    PendSV_Handler,
    SysTick_Handler
};

void Reset_Handler(void)
{
    const uint32_t *src = &_sidata;
    uint32_t *dst = &_sdata;

    while (dst < &_edata) {
        *dst = *src;
        dst++;
        src++;
    }
    dst = &_sbss;
    while (dst < &_ebss) {
        *dst = 0U;
        dst++;
    }
    (void)main();
    for (;;) {
    }
}

void Default_Handler(void)
{
    for (;;) {
    }
}
`;

const FREERTOS_MAIN = (name) => `/* ${name}: a FreeRTOS project start made by the CadCraft Firmware add-on.
   Two tasks and a queue: the sampler sends a count every 100 ms, the reporter takes it and calls board_led_set().
   board_init() and board_led_set() are yours to fill in for your board (src/board.c). */
#include <stdint.h>
#include "FreeRTOS.h"
#include "task.h"
#include "queue.h"
#include "board.h"

#define SAMPLER_STACK_WORDS  (configMINIMAL_STACK_SIZE * 2U)
#define REPORTER_STACK_WORDS (configMINIMAL_STACK_SIZE * 2U)
#define QUEUE_LENGTH         8U

static QueueHandle_t sample_queue;

static void sampler_task(void *arg);
static void reporter_task(void *arg);

static void sampler_task(void *arg)
{
    uint32_t count = 0U;

    (void)arg;
    for (;;) {
        count++;
        (void)xQueueSend(sample_queue, &count, 0U);
        vTaskDelay(pdMS_TO_TICKS(100U));
    }
}

static void reporter_task(void *arg)
{
    uint32_t value = 0U;

    (void)arg;
    for (;;) {
        if (xQueueReceive(sample_queue, &value, portMAX_DELAY) == pdTRUE) {
            board_led_set((value & 1U) != 0U);
        }
    }
}

int main(void)
{
    board_init();
    sample_queue = xQueueCreate(QUEUE_LENGTH, sizeof(uint32_t));
    if (sample_queue != NULL) {
        (void)xTaskCreate(sampler_task, "sampler", SAMPLER_STACK_WORDS, NULL, tskIDLE_PRIORITY + 2U, NULL);
        (void)xTaskCreate(reporter_task, "reporter", REPORTER_STACK_WORDS, NULL, tskIDLE_PRIORITY + 1U, NULL);
        vTaskStartScheduler();
    }
    for (;;) {
    }
}

/* Called by the kernel when a task overruns its stack (configCHECK_FOR_STACK_OVERFLOW). */
void vApplicationStackOverflowHook(TaskHandle_t task, char *task_name)
{
    (void)task;
    (void)task_name;
    for (;;) {
    }
}

/* Called by the kernel when its heap is used up (configUSE_MALLOC_FAILED_HOOK). */
void vApplicationMallocFailedHook(void)
{
    for (;;) {
    }
}
`;

const BOARD_H = `/* The two things the project start needs from your board. */
#ifndef BOARD_H
#define BOARD_H

#include <stdbool.h>

void board_init(void);
void board_led_set(bool on);

#endif
`;
const BOARD_C = `/* Fill these in for your board: clocks and the LED pin. They are empty on purpose: the add-on knows nothing about your chip. */
#include "board.h"

void board_init(void)
{
}

void board_led_set(bool on)
{
    (void)on;
}
`;

const FREERTOS_CONFIG = (ramSize) => `/* FreeRTOSConfig.h made by the CadCraft Firmware add-on. The names are the kernel's own configuration switches (see the kernel's
   documentation for each); the VALUES are starting figures, not advice for your product. Set configCPU_CLOCK_HZ to your clock. */
#ifndef FREERTOS_CONFIG_H
#define FREERTOS_CONFIG_H

#define configUSE_PREEMPTION                    1
#define configUSE_IDLE_HOOK                     0
#define configUSE_TICK_HOOK                     0
#define configCPU_CLOCK_HZ                      16000000UL
#define configTICK_RATE_HZ                      1000U
#define configMAX_PRIORITIES                    5
#define configMINIMAL_STACK_SIZE                128U
#define configTOTAL_HEAP_SIZE                   ${Math.max(2048, Math.floor(ramSize / 4))}U
#define configMAX_TASK_NAME_LEN                 12
#define configUSE_16_BIT_TICKS                  0
#define configIDLE_SHOULD_YIELD                 1
#define configUSE_MUTEXES                       1
#define configQUEUE_REGISTRY_SIZE               0
#define configCHECK_FOR_STACK_OVERFLOW          2
#define configUSE_MALLOC_FAILED_HOOK            1
#define configUSE_TIMERS                        0
#define configUSE_CO_ROUTINES                   0

#define INCLUDE_vTaskDelay                      1
#define INCLUDE_vTaskDelete                     0
#define INCLUDE_vTaskSuspend                    1

/* Interrupt priorities (Cortex-M): 4 priority bits is common, check your chip. */
#define configPRIO_BITS                         4
#define configLIBRARY_LOWEST_INTERRUPT_PRIORITY 15
#define configLIBRARY_MAX_SYSCALL_INTERRUPT_PRIORITY 5
#define configKERNEL_INTERRUPT_PRIORITY         (configLIBRARY_LOWEST_INTERRUPT_PRIORITY << (8 - configPRIO_BITS))
#define configMAX_SYSCALL_INTERRUPT_PRIORITY    (configLIBRARY_MAX_SYSCALL_INTERRUPT_PRIORITY << (8 - configPRIO_BITS))

/* The kernel's handlers take the names the vector table in src/startup.c uses. */
#define vPortSVCHandler     SVC_Handler
#define xPortPendSVHandler  PendSV_Handler
#define xPortSysTickHandler SysTick_Handler

#endif
`;

const FREERTOS_MAKEFILE = (name, c) => `# Makefile made by the CadCraft Firmware add-on. Needs GNU make and GCC for Arm (arm-none-eabi-gcc) on your computer.
# FREERTOS_DIR is where YOU put the FreeRTOS kernel (see README.md). Nothing is downloaded by this file.
PROJECT      := ${name}
FREERTOS_DIR ?= ../FreeRTOS-Kernel
PORT_DIR     := $(FREERTOS_DIR)/portable/GCC/${c.port}
BUILD        := build

CC      := arm-none-eabi-gcc
SIZE    := arm-none-eabi-size
OBJCOPY := arm-none-eabi-objcopy

CPU     := -mcpu=${c.cpu} -mthumb${c.fpu ? ' ' + c.fpu : ''}
CFLAGS  := $(CPU) -std=c99 -O2 -g -Wall -Wextra -ffunction-sections -fdata-sections -ffreestanding \\
           -Isrc -I$(FREERTOS_DIR)/include -I$(PORT_DIR)
LDFLAGS := $(CPU) -T linker.ld -nostartfiles -Wl,--gc-sections -Wl,-Map=$(BUILD)/$(PROJECT).map --specs=nano.specs --specs=nosys.specs

SRCS := src/main.c src/board.c src/startup.c \\
        $(FREERTOS_DIR)/tasks.c $(FREERTOS_DIR)/queue.c $(FREERTOS_DIR)/list.c \\
        $(PORT_DIR)/port.c $(FREERTOS_DIR)/portable/MemMang/heap_4.c
OBJS := $(patsubst %.c,$(BUILD)/%.o,$(notdir $(SRCS)))
VPATH := $(sort $(dir $(SRCS)))

.PHONY: all clean flash
all: $(BUILD)/$(PROJECT).elf $(BUILD)/$(PROJECT).bin
	$(SIZE) $(BUILD)/$(PROJECT).elf

$(BUILD)/%.o: %.c | $(BUILD)
	$(CC) $(CFLAGS) -c $< -o $@

$(BUILD)/$(PROJECT).elf: $(OBJS) linker.ld
	$(CC) $(OBJS) $(LDFLAGS) -o $@

$(BUILD)/$(PROJECT).bin: $(BUILD)/$(PROJECT).elf
	$(OBJCOPY) -O binary $< $@

$(BUILD):
	mkdir -p $(BUILD)

# Set this to the flashing command for your probe, for example:
#   openocd -f interface/stlink.cfg -f target/stm32f4x.cfg -c "program $(BUILD)/$(PROJECT).elf verify reset exit"
flash: $(BUILD)/$(PROJECT).elf
	@echo "Set the flash command for your probe in the Makefile."; false

clean:
	rm -rf $(BUILD)
`;

const FREERTOS_CMAKE = (name, c) => `# CMakeLists.txt made by the CadCraft Firmware add-on. Configure with:
#   cmake -S . -B build -DCMAKE_TOOLCHAIN_FILE=cmake/arm-gcc-toolchain.cmake -DFREERTOS_DIR=/path/to/FreeRTOS-Kernel
cmake_minimum_required(VERSION 3.20)
project(${name} C)

set(FREERTOS_DIR "\${CMAKE_SOURCE_DIR}/../FreeRTOS-Kernel" CACHE PATH "Where you put the FreeRTOS kernel")
set(PORT_DIR "\${FREERTOS_DIR}/portable/GCC/${c.port}")

add_executable(\${PROJECT_NAME}.elf
  src/main.c src/board.c src/startup.c
  \${FREERTOS_DIR}/tasks.c \${FREERTOS_DIR}/queue.c \${FREERTOS_DIR}/list.c
  \${PORT_DIR}/port.c \${FREERTOS_DIR}/portable/MemMang/heap_4.c)
target_include_directories(\${PROJECT_NAME}.elf PRIVATE src \${FREERTOS_DIR}/include \${PORT_DIR})
target_compile_options(\${PROJECT_NAME}.elf PRIVATE -std=c99 -O2 -g -Wall -Wextra -ffunction-sections -fdata-sections -ffreestanding)
target_link_options(\${PROJECT_NAME}.elf PRIVATE -T \${CMAKE_SOURCE_DIR}/linker.ld -nostartfiles -Wl,--gc-sections
  -Wl,-Map=\${CMAKE_BINARY_DIR}/\${PROJECT_NAME}.map --specs=nano.specs --specs=nosys.specs)
`;
const TOOLCHAIN = (c) => `# Toolchain file for GCC for Arm, made by the CadCraft Firmware add-on.
set(CMAKE_SYSTEM_NAME Generic)
set(CMAKE_SYSTEM_PROCESSOR arm)
set(CMAKE_C_COMPILER arm-none-eabi-gcc)
set(CMAKE_TRY_COMPILE_TARGET_TYPE STATIC_LIBRARY)
set(CPU_FLAGS "-mcpu=${c.cpu} -mthumb${c.fpu ? ' ' + c.fpu : ''}")
set(CMAKE_C_FLAGS_INIT "\${CPU_FLAGS}")
set(CMAKE_EXE_LINKER_FLAGS_INIT "\${CPU_FLAGS}")
`;
const GITIGNORE = `build/
*.o
*.elf
*.bin
*.hex
*.map
`;

const ZEPHYR_MAIN = (name) => `/* ${name}: a Zephyr project start made by the CadCraft Firmware add-on.
   Two threads and a message queue: the sampler sends a count every 100 ms, the reporter takes it and prints it. */
#include <stdint.h>
#include <zephyr/kernel.h>
#include <zephyr/sys/printk.h>

#define STACK_SIZE        1024
#define SAMPLER_PRIORITY  5
#define REPORTER_PRIORITY 6

K_MSGQ_DEFINE(sample_queue, sizeof(uint32_t), 8, 4);

static void sampler_thread(void *a, void *b, void *c)
{
    uint32_t count = 0U;

    ARG_UNUSED(a);
    ARG_UNUSED(b);
    ARG_UNUSED(c);
    for (;;) {
        count++;
        (void)k_msgq_put(&sample_queue, &count, K_NO_WAIT);
        (void)k_msleep(100);
    }
}

static void reporter_thread(void *a, void *b, void *c)
{
    uint32_t value = 0U;

    ARG_UNUSED(a);
    ARG_UNUSED(b);
    ARG_UNUSED(c);
    for (;;) {
        if (k_msgq_get(&sample_queue, &value, K_FOREVER) == 0) {
            printk("sample %u\\n", (unsigned int)value);
        }
    }
}

K_THREAD_DEFINE(sampler_id, STACK_SIZE, sampler_thread, NULL, NULL, NULL, SAMPLER_PRIORITY, 0, 0);
K_THREAD_DEFINE(reporter_id, STACK_SIZE, reporter_thread, NULL, NULL, NULL, REPORTER_PRIORITY, 0, 0);

int main(void)
{
    printk("${name} started\\n");
    return 0;
}
`;
const ZEPHYR_CMAKE = (name) => `# CMakeLists.txt made by the CadCraft Firmware add-on. Build with west from a Zephyr workspace (see README.md).
cmake_minimum_required(VERSION 3.20.0)
find_package(Zephyr REQUIRED HINTS $ENV{ZEPHYR_BASE})
project(${name})

target_sources(app PRIVATE src/main.c)
`;
const ZEPHYR_CONF = `# prj.conf made by the CadCraft Firmware add-on: the kernel options this start uses.
CONFIG_PRINTK=y
CONFIG_MAIN_STACK_SIZE=1024
`;

function readme(o, c) {
  const head = `# ${o.name}\n\nA ${o.rtos === 'zephyr' ? 'Zephyr' : 'FreeRTOS'} project start made by the CadCraft Firmware add-on. Every file here was generated from the add-on's own templates. **No kernel code is included.** We have not built this start against the real kernel: treat it as a first draft and check it.\n\n`;
  if (o.rtos === 'zephyr') return head + `## What you need\n\n- A Zephyr workspace and its tools, set up as Zephyr's own Getting Started guide says (docs.zephyrproject.org). Zephyr is under the Apache-2.0 licence.\n- Your board's name as Zephyr knows it. This start uses \`${o.board}\`.\n\n## Build and flash\n\n    west build -b ${o.board} .\n    west flash\n\nThe linker script and the start-up code come from Zephyr for your board, so this start has none.\n\n## Files\n\n- \`src/main.c\`: two threads and a message queue.\n- \`prj.conf\`: kernel options.\n- \`CMakeLists.txt\`: the application.\n`;
  return head + `## What you need\n\n- GCC for Arm (\`arm-none-eabi-gcc\`) and GNU make or CMake on your computer.\n- The FreeRTOS kernel, which you get yourself from its own project (github.com/FreeRTOS/FreeRTOS-Kernel, MIT licence) and put beside this folder as \`../FreeRTOS-Kernel\`, or anywhere else and say where: \`make FREERTOS_DIR=/path/to/FreeRTOS-Kernel\`.\n\n## Build\n\n    make\n\nor\n\n    cmake -S . -B build -DCMAKE_TOOLCHAIN_FILE=cmake/arm-gcc-toolchain.cmake\n    cmake --build build\n\nThe build writes \`build/${o.name}.map\`: open it in the Firmware add-on's Memory map section.\n\n## Before it runs on your board\n\n- \`linker.ld\` was made from the figures you typed: flash ${hx(o.flashOrigin)} + ${Math.round(o.flashSize)} bytes, RAM ${hx(o.ramOrigin)} + ${Math.round(o.ramSize)} bytes. Check them against the chip's data sheet.\n- \`src/startup.c\` holds only the vectors every Cortex-M core has. Add your chip's interrupt vectors.\n- \`src/board.c\` is empty: set up the clocks and the LED pin.\n- \`src/FreeRTOSConfig.h\`: set \`configCPU_CLOCK_HZ\` and the priority bits for your chip. The kernel port used is \`portable/GCC/${c.port}\` for ${c.cpu}.\n- Set the flash command for your probe in the Makefile (\`make flash\`).\n`;
}

export function pipelineFile({ rtos = 'freertos', pipeline = 'github', name = 'firmware', board = DEFAULTS.board } = {}) {
  const n = safeName(name);
  if (rtos === 'zephyr') {
    if (pipeline === 'gitlab') return { path: '.gitlab-ci.yml', text: `# Build pipeline made by the CadCraft Firmware add-on. Not run by us: check it against your runner.\nbuild:\n  image: ghcr.io/zephyrproject-rtos/ci:latest\n  variables:\n    ZEPHYR_SDK_INSTALL_DIR: /opt/toolchains/zephyr-sdk\n  script:\n    - west init -m https://github.com/zephyrproject-rtos/zephyr --mr main ../zephyrproject\n    - cd ../zephyrproject && west update --narrow -o=--depth=1 && cd -\n    - export ZEPHYR_BASE=$PWD/../zephyrproject/zephyr\n    - west build -b ${board} .\n  artifacts:\n    paths:\n      - build/zephyr/zephyr.elf\n      - build/zephyr/zephyr.map\n` };
    return { path: '.github/workflows/build.yml', text: `# Build pipeline made by the CadCraft Firmware add-on. Not run by us: check it against your runner.\nname: build\non: [push, pull_request]\njobs:\n  build:\n    runs-on: ubuntu-latest\n    container: ghcr.io/zephyrproject-rtos/ci:latest\n    env:\n      ZEPHYR_SDK_INSTALL_DIR: /opt/toolchains/zephyr-sdk\n    steps:\n      - uses: actions/checkout@v4\n        with:\n          path: app\n      - name: Get Zephyr\n        run: |\n          west init -m https://github.com/zephyrproject-rtos/zephyr --mr main zephyrproject\n          cd zephyrproject && west update --narrow -o=--depth=1\n      - name: Build\n        run: |\n          export ZEPHYR_BASE=$PWD/zephyrproject/zephyr\n          west build -b ${board} app\n      - uses: actions/upload-artifact@v4\n        with:\n          name: ${n}\n          path: |\n            build/zephyr/zephyr.elf\n            build/zephyr/zephyr.map\n` };
  }
  if (pipeline === 'gitlab') return { path: '.gitlab-ci.yml', text: `# Build pipeline made by the CadCraft Firmware add-on. Not run by us: check it against your runner.\nbuild:\n  image: ubuntu:24.04\n  before_script:\n    - apt-get update && apt-get install -y --no-install-recommends gcc-arm-none-eabi libnewlib-arm-none-eabi make git ca-certificates\n    - git clone --depth 1 https://github.com/FreeRTOS/FreeRTOS-Kernel.git ../FreeRTOS-Kernel\n  script:\n    - make\n  artifacts:\n    paths:\n      - build/${n}.elf\n      - build/${n}.bin\n      - build/${n}.map\n` };
  return { path: '.github/workflows/build.yml', text: `# Build pipeline made by the CadCraft Firmware add-on. Not run by us: check it against your runner.\nname: build\non: [push, pull_request]\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - name: Get the compiler\n        run: sudo apt-get update && sudo apt-get install -y --no-install-recommends gcc-arm-none-eabi libnewlib-arm-none-eabi make\n      - name: Get the kernel\n        run: git clone --depth 1 https://github.com/FreeRTOS/FreeRTOS-Kernel.git ../FreeRTOS-Kernel\n      - name: Build\n        run: make\n      - uses: actions/upload-artifact@v4\n        with:\n          name: ${n}\n          path: |\n            build/${n}.elf\n            build/${n}.bin\n            build/${n}.map\n` };
}

export function projectStart(input = {}) {
  const o = { ...DEFAULTS, ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== '' && v !== null && v !== undefined)) };
  const problems = [];
  if (!RTOS.includes(o.rtos)) { problems.push({ field: 'rtos', why: 'choice' }); o.rtos = DEFAULTS.rtos; }
  if (!CORES[o.core]) { problems.push({ field: 'core', why: 'choice' }); o.core = DEFAULTS.core; }
  if (!PIPELINES.includes(o.pipeline)) o.pipeline = DEFAULTS.pipeline;
  o.name = safeName(o.name);
  o.board = /^[a-z0-9_]{1,60}$/.test(String(o.board)) ? String(o.board) : (problems.push({ field: 'board', why: 'name' }), DEFAULTS.board);
  for (const k of ['flashOrigin', 'flashSize', 'ramOrigin', 'ramSize']) { o[k] = Number(o[k]); if (!Number.isFinite(o[k]) || o[k] < 0 || o[k] > 0xffffffff || (/Size$/.test(k) && o[k] < 1024)) { problems.push({ field: k, why: 'range' }); o[k] = DEFAULTS[k]; } }
  if (o.flashOrigin < o.ramOrigin + o.ramSize && o.ramOrigin < o.flashOrigin + o.flashSize) problems.push({ field: 'ramOrigin', why: 'overlap' });
  const c = CORES[o.core], files = {}, pipe = pipelineFile(o);
  if (o.rtos === 'zephyr') {
    files['README.md'] = readme(o, c); files['CMakeLists.txt'] = ZEPHYR_CMAKE(o.name); files['prj.conf'] = ZEPHYR_CONF; files['src/main.c'] = ZEPHYR_MAIN(o.name);
    files['.gitignore'] = 'build/\n';
  } else {
    files['README.md'] = readme(o, c); files['Makefile'] = FREERTOS_MAKEFILE(o.name, c); files['CMakeLists.txt'] = FREERTOS_CMAKE(o.name, c); files['cmake/arm-gcc-toolchain.cmake'] = TOOLCHAIN(c);
    files['linker.ld'] = linkerScript(o); files['src/main.c'] = FREERTOS_MAIN(o.name); files['src/board.h'] = BOARD_H; files['src/board.c'] = BOARD_C; files['src/startup.c'] = STARTUP; files['src/FreeRTOSConfig.h'] = FREERTOS_CONFIG(o.ramSize);
    files['.gitignore'] = GITIGNORE;
  }
  files[pipe.path] = pipe.text;
  return { files, options: o, problems, notes: ['firmware.start.note.nokernel', 'firmware.start.note.notbuilt', o.rtos === 'zephyr' ? 'firmware.start.note.zephyr' : 'firmware.start.note.freertos'] };
}
