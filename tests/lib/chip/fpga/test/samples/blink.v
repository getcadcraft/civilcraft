module blink(input clk, output reg led);
  reg [3:0] n = 0;
  always @(posedge clk) begin n <= n + 1; led <= n[3]; end
endmodule
