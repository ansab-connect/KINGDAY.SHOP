/** Kerala places we deliver to, for the /kids-shop/[place] pages (local search: "kids shop in Malappuram"). */
export type Place = {
  slug: string;
  name: string;
  /** Other names people type (old English names, towns). */
  alt: string[];
  ml: string;
  /** Approximate road distance from our Kozhikode store, km (0 = the store's own city). */
  km: number;
  towns: string[];
};

export const PLACES: Place[] = [
  { slug: "kozhikode", name: "Kozhikode", alt: ["Calicut"], ml: "കോഴിക്കോട്", km: 0, towns: ["Calicut city", "Palayam", "Mavoor Road", "Feroke", "Ramanattukara", "Koyilandy", "Vadakara", "Thamarassery", "Mukkam", "Kunnamangalam", "Balussery", "Perambra"] },
  { slug: "malappuram", name: "Malappuram", alt: [], ml: "മലപ്പുറം", km: 50, towns: ["Manjeri", "Kondotty", "Perinthalmanna", "Tirur", "Kottakkal", "Nilambur", "Ponnani", "Valanchery", "Tanur", "Areekode"] },
  { slug: "kannur", name: "Kannur", alt: ["Cannanore"], ml: "കണ്ണൂർ", km: 92, towns: ["Thalassery", "Payyanur", "Taliparamba", "Mattannur", "Iritty", "Koothuparamba"] },
  { slug: "kasaragod", name: "Kasaragod", alt: [], ml: "കാസർഗോഡ്", km: 180, towns: ["Kanhangad", "Nileshwaram", "Uppala", "Cheruvathur"] },
  { slug: "wayanad", name: "Wayanad", alt: ["Kalpetta"], ml: "വയനാട്", km: 72, towns: ["Kalpetta", "Sulthan Bathery", "Mananthavady", "Meenangadi", "Vythiri"] },
  { slug: "palakkad", name: "Palakkad", alt: ["Palghat"], ml: "പാലക്കാട്", km: 125, towns: ["Ottapalam", "Shoranur", "Mannarkkad", "Pattambi", "Chittur", "Alathur"] },
  { slug: "thrissur", name: "Thrissur", alt: ["Trichur"], ml: "തൃശ്ശൂർ", km: 115, towns: ["Guruvayur", "Kunnamkulam", "Chalakudy", "Irinjalakuda", "Kodungallur", "Chavakkad", "Wadakkanchery"] },
  { slug: "ernakulam", name: "Ernakulam", alt: ["Kochi", "Cochin"], ml: "എറണാകുളം", km: 185, towns: ["Kochi", "Aluva", "Kakkanad", "Edappally", "Perumbavoor", "Muvattupuzha", "Angamaly", "Kothamangalam", "Tripunithura"] },
  { slug: "idukki", name: "Idukki", alt: [], ml: "ഇടുക്കി", km: 260, towns: ["Thodupuzha", "Kattappana", "Munnar", "Adimali", "Nedumkandam"] },
  { slug: "kottayam", name: "Kottayam", alt: [], ml: "കോട്ടയം", km: 245, towns: ["Changanassery", "Pala", "Ettumanoor", "Vaikom", "Kanjirappally"] },
  { slug: "alappuzha", name: "Alappuzha", alt: ["Alleppey"], ml: "ആലപ്പുഴ", km: 240, towns: ["Cherthala", "Kayamkulam", "Mavelikkara", "Haripad", "Chengannur"] },
  { slug: "pathanamthitta", name: "Pathanamthitta", alt: [], ml: "പത്തനംതിട്ട", km: 290, towns: ["Thiruvalla", "Adoor", "Ranni", "Kozhencherry", "Konni"] },
  { slug: "kollam", name: "Kollam", alt: ["Quilon"], ml: "കൊല്ലം", km: 330, towns: ["Karunagappally", "Kottarakkara", "Punalur", "Chavara", "Paravur"] },
  { slug: "thiruvananthapuram", name: "Thiruvananthapuram", alt: ["Trivandrum"], ml: "തിരുവനന്തപുരം", km: 390, towns: ["Trivandrum city", "Neyyattinkara", "Attingal", "Nedumangad", "Varkala", "Kazhakkoottam"] },
];

export const placeBySlug = (slug: string) => PLACES.find((p) => p.slug === slug) ?? null;

/** "Kozhikode (Calicut)" style label. */
export const placeLabel = (p: Place) => (p.alt[0] ? `${p.name} (${p.alt[0]})` : p.name);
