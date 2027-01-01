// One player on each line: "10 Ali", "10. Ali" or only a name or number.
export const parseSquad = (value) => value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
  const m = line.match(/^(\d{1,3})[.)\s-]+(.+)$/);
  return m ? { number: Number(m[1]), name: m[2] } : { name: line };
});
