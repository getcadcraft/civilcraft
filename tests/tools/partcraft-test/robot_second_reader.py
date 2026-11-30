# SPDX-License-Identifier: Apache-2.0
"""A second reader of the robot files PartCraft writes (0.12 ORS4.6), used by test-ors4-asm.mjs when mujoco and yourdfpy are there:
MJCF loaded and posed by MuJoCo, URDF by yourdfpy. Reads job.json {dir, urdf, mjcf, poses: [{q: {joint: value}, links: {link: [12 numbers]}}]}
and prints the largest difference from the expected link frames (rotation entries and metres alike), and MuJoCo's masses."""
import json, sys

import mujoco
import numpy as np
import yourdfpy

job = json.load(open(sys.argv[1]))
out = {"urdf": 0.0, "mjcf": 0.0, "urdfLinks": 0, "mjcfBodies": 0, "mass": {}}
model = mujoco.MjModel.from_xml_path(job["dir"] + "/" + job["mjcf"])
data = mujoco.MjData(model)
robot = yourdfpy.URDF.load(job["dir"] + "/" + job["urdf"], load_meshes=False, build_collision_scene_graph=False)
for name in job["poses"][0]["links"]:
    i = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_BODY, name)
    if i >= 0:
        out["mass"][name] = [float(model.body_mass[i]), [float(v) for v in model.body_ipos[i]], sorted(float(v) for v in model.body_inertia[i])]
for pose in job["poses"]:
    data.qpos[:] = model.qpos0
    for name, v in pose["q"].items():
        j = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, name)
        if j < 0:
            raise SystemExit("MJCF has no joint " + name)
        data.qpos[model.jnt_qposadr[j]] = v
    mujoco.mj_kinematics(model, data)
    robot.update_cfg({n: np.float64(v) for n, v in pose["q"].items() if n in robot.actuated_joint_names})
    for name, want in pose["links"].items():
        R, p = np.array(want[:9]).reshape(3, 3), np.array(want[9:])
        i = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_BODY, name)
        if i < 0:
            raise SystemExit("MJCF has no body " + name)
        out["mjcf"] = max(out["mjcf"], float(np.abs(data.xmat[i].reshape(3, 3) - R).max()), float(np.abs(data.xpos[i] - p).max()))
        T = robot.get_transform(name, robot.base_link)
        out["urdf"] = max(out["urdf"], float(np.abs(T[:3, :3] - R).max()), float(np.abs(T[:3, 3] - p).max()))
    out["urdfLinks"] = len(pose["links"])
    out["mjcfBodies"] = len(pose["links"])
out["neq"] = int(model.neq)
print(json.dumps(out))
