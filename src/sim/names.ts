// Which verb goes with the name of a unit (#397): "Legion I is routing", "Marines are routing". Owned by the Sim agent.

/** The unit is named after the one man who leads it, or is his guard. */
export const oneMan = (name: string): boolean => /^(General|Legate|Chief|Captain) |'s Guard$/.test(name);
/** The name is a plural: "Marines", "Bowmen II", "Javelins I (2)". Names of one man are not, whatever they end in. */
export const plural = (name: string): boolean => !oneMan(name) && /(s|men|Mourned)$/.test(name.replace(/( [IVXL]+| \d+)?( \(\d+\))?$/, ''));
