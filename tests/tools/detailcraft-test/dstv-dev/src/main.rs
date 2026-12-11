// SPDX-License-Identifier: Apache-2.0
//! dev-nc1-runner: a black-box test oracle for DetailCraft's DSTV NC1 files. It reads each file named on the command
//! line with D.E.V.'s NC1 reader (shared/nc1.rs of github.com/DraftCraft-DEV/nc1-import-plugin, MIT OR Apache-2.0,
//! fetched by build.sh at a pinned commit, never kept in this repository) and prints one JSON line per file:
//!   { "file", "ok", "error"?, "header": {…}, "holes": [[face, x, y, d, rest…]], "outlines": [[[face, x, y, r]…]],
//!     "cutouts": […], "other": [{ "code", "lines" }], "notes": […], "rewrite": the reader's own write-back }
//! Test-only: never part of the app.

#[path = "../vendor/nc1.rs"]
#[allow(dead_code)]
mod nc1;

use nc1::*;
use std::fmt::Write as _;

fn js(s: &str) -> String {
    let mut o = String::from("\"");
    for c in s.chars() {
        match c {
            '"' => o.push_str("\\\""),
            '\\' => o.push_str("\\\\"),
            '\n' => o.push_str("\\n"),
            '\r' => o.push_str("\\r"),
            '\t' => o.push_str("\\t"),
            c if (c as u32) < 0x20 => { let _ = write!(o, "\\u{:04x}", c as u32); }
            c => o.push(c),
        }
    }
    o.push('"');
    o
}
fn n(v: &Nc1Num) -> String {
    if v.value.is_finite() { format!("{}", v.value) } else { "null".into() }
}
fn on(v: &Option<Nc1Num>) -> String { v.as_ref().map(n).unwrap_or_else(|| "null".into()) }
fn nums(v: &[Nc1Num]) -> String {
    v.iter().map(|x| if x.suffix.is_empty() { n(x) } else { format!("[{},{}]", n(x), js(&x.suffix)) }).collect::<Vec<_>>().join(",")
}
fn face(f: &Option<Nc1Face>) -> String {
    match f {
        Some(Nc1Face::Front) => "\"v\"".into(),
        Some(Nc1Face::Under) => "\"u\"".into(),
        Some(Nc1Face::Over) => "\"o\"".into(),
        Some(Nc1Face::Behind) => "\"h\"".into(),
        None => "null".into(),
    }
}
fn contours(cs: &[Nc1Contour]) -> String {
    let v: Vec<String> = cs
        .iter()
        .map(|c| {
            let p: Vec<String> = c
                .points
                .iter()
                .map(|p| format!("[{},{},{},{}{}{}]", face(&p.face), n(&p.x), n(&p.y), on(&p.radius), if p.rest.is_empty() { "" } else { "," }, nums(&p.rest)))
                .collect();
            format!("[{}]", p.join(","))
        })
        .collect();
    format!("[{}]", v.join(","))
}

fn main() {
    for file in std::env::args().skip(1) {
        let bytes = match std::fs::read(&file) {
            Ok(b) => b,
            Err(e) => { println!("{{\"file\":{},\"ok\":false,\"error\":{}}}", js(&file), js(&e.to_string())); continue; }
        };
        match read_nc1_bytes(&bytes) {
            Err(e) => println!("{{\"file\":{},\"ok\":false,\"error\":{}}}", js(&file), js(&e)),
            Ok(p) => {
                let h = &p.header;
                let header = format!(
                    "{{\"order\":{},\"drawing\":{},\"phase\":{},\"piece\":{},\"steel\":{},\"quantity\":{},\"profile\":{},\"code\":{},\"length\":{},\"height\":{},\"flangeWidth\":{},\"flangeThickness\":{},\"webThickness\":{},\"radius\":{},\"rest\":[{}]}}",
                    js(&h.order), js(&h.drawing), js(&h.phase), js(&h.piece), js(&h.steel_grade), on(&h.quantity), js(&h.profile), js(&h.code),
                    on(&h.length), on(&h.height), on(&h.flange_width), on(&h.flange_thickness), on(&h.web_thickness), on(&h.radius),
                    h.rest.iter().map(|s| js(s)).collect::<Vec<_>>().join(",")
                );
                let holes: Vec<String> = p.holes.iter().map(|o| format!("[{},{},{},{}{}{}]", face(&o.face), n(&o.x), n(&o.y), n(&o.diameter), if o.rest.is_empty() { "" } else { "," }, nums(&o.rest))).collect();
                let other: Vec<String> = p.other.iter().map(|b| format!("{{\"code\":{},\"lines\":[{}]}}", js(&b.code), b.lines.iter().map(|l| js(l)).collect::<Vec<_>>().join(","))).collect();
                let notes: Vec<String> = p.notes.iter().map(|s| js(s)).collect();
                println!(
                    "{{\"file\":{},\"ok\":true,\"header\":{},\"holes\":[{}],\"outlines\":{},\"cutouts\":{},\"other\":[{}],\"notes\":[{}],\"rewrite\":{}}}",
                    js(&file), header, holes.join(","), contours(&p.outlines), contours(&p.cutouts), other.join(","), notes.join(","), js(&write_nc1(&p))
                );
            }
        }
    }
}
