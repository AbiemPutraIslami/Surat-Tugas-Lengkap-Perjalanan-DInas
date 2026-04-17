export function terbilang(angka: number): string {
  if (angka === undefined || angka === null || isNaN(angka)) return "";
  angka = Math.abs(Math.floor(angka));

  const words = [
    "", "Satu", "Dua", "Tiga", "Empat", "Lima", "Enam", 
    "Tujuh", "Delapan", "Sembilan", "Sepuluh", "Sebelas"
  ];
  let res = "";

  if (angka < 12) res = words[angka];
  else if (angka < 20) res = terbilang(angka - 10) + " Belas";
  else if (angka < 100) res = terbilang(Math.floor(angka / 10)) + " Puluh " + terbilang(angka % 10);
  else if (angka < 200) res = "Seratus " + terbilang(angka - 100);
  else if (angka < 1000) res = terbilang(Math.floor(angka / 100)) + " Ratus " + terbilang(angka % 100);
  else if (angka < 2000) res = "Seribu " + terbilang(angka - 1000);
  else if (angka < 1000000) res = terbilang(Math.floor(angka / 1000)) + " Ribu " + terbilang(angka % 1000);
  else if (angka < 1000000000) res = terbilang(Math.floor(angka / 1000000)) + " Juta " + terbilang(angka % 1000000);
  else if (angka < 1000000000000) res = terbilang(Math.floor(angka / 1000000000)) + " Miliar " + terbilang(angka % 1000000000);
  else res = "Angka terlalu besar";

  return res.replace(/\s+/g, " ").trim();
}
