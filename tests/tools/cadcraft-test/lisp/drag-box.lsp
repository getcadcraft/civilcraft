;; SPDX-License-Identifier: Apache-2.0
;; drag-box.lsp — a rectangle that follows the pointer from a first corner and is made on the click (CadCraft's LISP corpus, MW.411).
;; Uses grread, grvecs, redraw and entmake. The help topic "Run LISP routines" shows the same routine.
;; test: {"what": "DRAGBOX: pick a corner, click the other: one closed polyline at the two points", "command": "DRAGBOX", "input": [[0, 0], [8, 5]], "expect": "doc.all().length === 1 && doc.all()[0].closed && doc.all()[0].pts.length === 4 && doc.all()[0].pts[2].x === 8 && doc.all()[0].pts[2].y === 5"}

(defun c:DRAGBOX ( / p1 g p2 x1 y1 x2 y2 done)
  (setq p1 (getpoint "\nFirst corner: "))
  (if p1
    (progn
      (setq x1 (car p1) y1 (cadr p1))
      (while (not done)
        (setq g (grread T))
        (cond
          ((= 5 (car g))                       ; the pointer moved: draw the rectangle again
           (setq p2 (cadr g) x2 (car p2) y2 (cadr p2))
           (redraw)
           (grvecs (list 1 (list x1 y1) (list x2 y1)
                           (list x2 y1) (list x2 y2)
                           (list x2 y2) (list x1 y2)
                           (list x1 y2) (list x1 y1))))
          ((= 3 (car g))                       ; a click: this is the other corner
           (setq p2 (cadr g) x2 (car p2) y2 (cadr p2) done T))))
      (redraw)
      (entmake (list '(0 . "LWPOLYLINE") '(100 . "AcDbEntity") '(100 . "AcDbPolyline")
                     (cons 90 4) (cons 70 1)
                     (list 10 x1 y1) (list 10 x2 y1) (list 10 x2 y2) (list 10 x1 y2)))))
  (princ))
