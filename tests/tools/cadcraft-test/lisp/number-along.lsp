;; SPDX-License-Identifier: Apache-2.0
;; number-along.lsp — a point and a number every typed distance along a picked curve (CadCraft's LISP corpus, MW.173).
;; Uses vlax-curve-getEndParam, getDistAtParam, getPointAtDist, getParamAtDist, getFirstDeriv and isClosed.
;; The number sits beside the curve, on the left of the direction of travel.
;; test: {"what": "a polyline with an arc, every 5: marks and numbers along it, on the arc too", "setup": "(entmake '((0 . \"LWPOLYLINE\") (90 . 4) (70 . 0) (10 0.0 0.0) (10 10.0 0.0) (42 . 1.0) (10 10.0 10.0) (10 0.0 10.0)))", "command": "NUMALONG", "input": [[5, 0], "5"], "expect": "doc.all().filter((e) => e.type === 'point').length === 8 && doc.all().filter((e) => e.type === 'text').map((e) => e.s).join(',') === '1,2,3,4,5,6,7,8' && doc.all().some((e) => e.type === 'point' && e.x > 12 && e.y > 1 && e.y < 9)"}

(vl-load-com)

(defun c:numalong ( / pick curve step total count i d pt deriv ang size )
  (if (and (setq pick (entsel "\nPick a curve to number along: "))
           (setq curve (car pick))
           (setq step (getdist "\nDistance between numbers: "))
           (> step 0.0))
    (progn
      (setq total (vlax-curve-getDistAtParam curve (vlax-curve-getEndParam curve))
            count (fix (+ (/ total step) 1e-9))
            size  (* step 0.2)
            i     0)
      ;; on a closed curve the end is the start again: no second number there
      (if (and (vlax-curve-isClosed curve) (equal (* count step) total 1e-6))
        (setq count (1- count)))
      (while (<= i count)
        (setq d     (min (* i step) total)
              pt    (vlax-curve-getPointAtDist curve d)
              deriv (vlax-curve-getFirstDeriv curve (vlax-curve-getParamAtDist curve d))
              ang   (+ (angle '(0.0 0.0 0.0) deriv) (/ pi 2.0)))
        (entmake (list '(0 . "POINT") (cons 10 pt)))
        (entmake (list '(0 . "TEXT") (cons 10 (polar pt ang size)) (cons 40 size) (cons 1 (itoa (1+ i)))))
        (setq i (1+ i)))
      (princ (strcat "\n" (itoa (1+ count)) " numbers placed."))))
  (princ))
