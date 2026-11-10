// Photographs from Wikimedia Commons (Creative Commons), stored in /public/photos and
// credited in the footer. Swap in your own by replacing the files or changing `src`.

export interface Photo {
  src: string;
  alt: string;
  credit: string;
  href: string;
  position?: string;
}

export const photos = {
  sunset: {
    src: "/photos/sunset.jpg",
    alt: "Figures wading on a tidal flat, silhouetted against an orange sunset",
    credit: "Leodb",
    href: "https://commons.wikimedia.org/wiki/File:Sunset_Agta_Beach_Resort_-_Biliran_Philippines.jpg",
    position: "45% 70%",
  },
  tokyo: {
    src: "/photos/tokyo.jpg",
    alt: "A tree-lined avenue packed with traffic at sunset, seen from a footbridge in Tokyo",
    credit: "gog.creator",
    href: "https://commons.wikimedia.org/wiki/File:Omotesando_Avenue_at_sunset_from_pedestrian_bridge,_Jingumae,_Shibuya,_Tokyo.jpg",
  },
  hongKong: {
    src: "/photos/hong-kong.jpg",
    alt: "A rank of red taxis waiting in front of Hong Kong towers",
    credit: "Diego Delso",
    href: "https://commons.wikimedia.org/wiki/File:Kowloon_Waterfront,_Hong_Kong,_2013-08-09,_DD_05.jpg",
  },
  bangkok: {
    src: "/photos/bangkok.jpg",
    alt: "Terracotta temple roofs and trees seen from above in Bangkok",
    credit: "Satdeep Gill",
    href: "https://commons.wikimedia.org/wiki/File:Rooftops_in_Phra_Nakhon.jpg",
  },
  cebu: {
    src: "/photos/cebu.jpg",
    alt: "The Cebu-Mactan cable-stayed bridge crossing the strait in front of the Cebu City skyline",
    credit: "Patrickroque01",
    href: "https://commons.wikimedia.org/wiki/File:Cebu_City_skyline,_CCLEX_Bridge,_Cebu_Strait_(Cebu_City;_01-17-2025).jpg",
    position: "50% 45%",
  },
  suite: {
    src: "/photos/suite.jpg",
    alt: "A four-poster bed with white drapes in a hotel suite with tall shuttered doors",
    credit: "Basile Morin",
    href: "https://commons.wikimedia.org/wiki/File:Canopy_bed_of_Khan_Pool_Suite_in_Amantaka_luxury_Resort_%26_Hotel_in_Luang_Prabang_Laos.jpg",
  },
} satisfies Record<string, Photo>;
