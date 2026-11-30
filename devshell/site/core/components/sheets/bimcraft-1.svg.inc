<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" class="cc-dwg">
  <defs>
    <pattern id="__ID__-e" width="14" height="14" patternUnits="userSpaceOnUse"><path class="t" d="M0,14 L14,0 M-3,3 L3,-3 M11,17 L17,11"/><path class="t" d="M3,14 L14,3" style="opacity:.5"/></pattern>
    <pattern id="__ID__-c" width="18" height="18" patternUnits="userSpaceOnUse"><circle class="dot" cx="4" cy="5" r="1"/><circle class="dot" cx="13" cy="12" r=".9"/><path class="t" d="M9,3 l3,4 h-5 z"/></pattern>
  </defs>
  <!-- earth -->
  <path d="M30,310 H88 V352 H124 V310 H456 V352 H492 V310 H610 V372 H30 Z" fill="url(#__ID__-e)" stroke="none"/>
  <path class="m" d="M30,310 H88 M492,310 H610"/>
  <!-- footings + slab on grade (concrete) -->
  <path d="M88,310 H124 V352 H88 Z M456,310 H492 V352 H456 Z M112,300 H468 V310 H112 Z" fill="url(#__ID__-c)" stroke="none"/>
  <path class="k" d="M88,310 V352 H124 V310 M456,310 V352 H492 V310 M112,300 H468 M112,310 H456"/>
  <!-- walls cut, with window openings -->
  <path class="po" d="M100,110 H112 V130 H100 Z M100,180 H112 V225 H100 Z M100,275 H112 V310 H100 Z"/>
  <path class="po" d="M468,110 H480 V130 H468 Z M468,180 H480 V225 H468 Z M468,275 H480 V310 H468 Z"/>
  <path class="t" d="M106,130 V180 M103,130 V180 M109,130 V180 M106,225 V275 M103,225 V275 M109,225 V275 M474,130 V180 M471,130 V180 M477,130 V180 M474,225 V275 M471,225 V275 M477,225 V275"/>
  <!-- first floor slab -->
  <path class="po" d="M112,200 H468 V212 H112 Z"/>
  <!-- ceiling + roof -->
  <path class="m" d="M100,110 H480"/>
  <path class="po" d="M64,128 L290,30 L516,128 L508,136 L290,42 L72,136 Z"/>
  <path class="t" d="M290,42 V110 M200,81 V110 M380,81 V110"/>
  <!-- interior beyond: door + stair -->
  <path class="t" d="M300,300 V236 H332 V300 M326,270 h-4"/>
  <path class="m" d="M360,300 V289 H371 V278 H382 V267 H393 V256 H404 V245 H415 V234 H426 V223 H437 V212"/>
  <path class="t" d="M360,300 L437,212 M134,212 V300"/>
  <path class="t" d="M134,180 h80 M134,188 h80"/>
  <!-- grids -->
  <path class="cl" d="M106,316 V358 M474,316 V358"/>
  <g class="an">
    <circle class="m" cx="106" cy="372" r="11"/><text class="mid" x="106" y="377">A</text>
    <circle class="m" cx="474" cy="372" r="11"/><text class="mid" x="474" y="377">B</text>
    <!-- level markers -->
    <path class="cl" d="M480,300 H596 M480,200 H596 M480,110 H596 M290,30 H596"/>
    <path class="dot" d="M544,290 h14 l-7,10 z M544,190 h14 l-7,10 z M544,100 h14 l-7,10 z M544,20 h14 l-7,10 z"/>
    <text x="562" y="292">Level 0</text><text class="tx-s" x="562" y="316">±0.00</text>
    <text x="562" y="192">Level 1</text><text class="tx-s" x="562" y="216">+3.00</text>
    <text x="562" y="102">Eaves</text><text class="tx-s" x="562" y="126">+5.70</text>
    <text x="562" y="22">Ridge</text><text class="tx-s" x="562" y="46">+8.10</text>
    <!-- dim string -->
    <path class="t" d="M44,300 H92 M44,200 H92 M44,110 H92 M44,30 H92"/>
    <path class="t" d="M52,24 V306"/>
    <path class="tk" d="M47,305 l10,-10 M47,205 l10,-10 M47,115 l10,-10 M47,35 l10,-10"/>
    <text class="mid tx-s" transform="translate(46 250) rotate(-90)">3000</text>
    <text class="mid tx-s" transform="translate(46 155) rotate(-90)">2700</text>
    <text class="mid tx-s" transform="translate(46 70) rotate(-90)">2400</text>
    <text class="tx-s" x="150" y="252">Living</text>
    <text class="tx-s" x="150" y="160">Bedroom</text>
    <text class="tx-s" x="384" y="334">Slab on grade</text>
  </g>
</svg>
