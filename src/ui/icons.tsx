import {
  IoAirplane, IoBag, IoBarbell, IoBicycle, IoBook, IoBus, IoBusiness, IoCafe, IoCamera, IoCar, IoCard, IoCart, IoCash, IoFastFood, IoFilm, IoFlash,
  IoGameController, IoGift, IoGlobe, IoHeart, IoHome, IoLaptop, IoLeaf, IoMedkit, IoMusicalNotes, IoPaw, IoPeople, IoPhonePortrait,
  IoPricetag, IoReceipt, IoRestaurant, IoSchool, IoShield, IoShirt, IoStar, IoTicket, IoTrain, IoTv, IoWater, IoWifi,
} from 'react-icons/io5';

export const ICONS: Record<string, { Icon: (p: any) => any; label: string }> = {
  restaurant: { Icon: IoRestaurant, label: 'Fork and knife' }, cafe: { Icon: IoCafe, label: 'Cup' }, fastfood: { Icon: IoFastFood, label: 'Fast food' }, cart: { Icon: IoCart, label: 'Cart' },
  bag: { Icon: IoBag, label: 'Bag' }, shirt: { Icon: IoShirt, label: 'Shirt' }, gift: { Icon: IoGift, label: 'Gift' }, home: { Icon: IoHome, label: 'House' },
  flash: { Icon: IoFlash, label: 'Electricity' }, water: { Icon: IoWater, label: 'Water' }, wifi: { Icon: IoWifi, label: 'Wi-Fi' }, phone: { Icon: IoPhonePortrait, label: 'Phone' },
  tv: { Icon: IoTv, label: 'TV' }, receipt: { Icon: IoReceipt, label: 'Receipt' }, car: { Icon: IoCar, label: 'Car' }, bus: { Icon: IoBus, label: 'Bus' },
  train: { Icon: IoTrain, label: 'Train' }, bicycle: { Icon: IoBicycle, label: 'Bicycle' }, airplane: { Icon: IoAirplane, label: 'Aeroplane' }, globe: { Icon: IoGlobe, label: 'Globe' },
  book: { Icon: IoBook, label: 'Book' }, school: { Icon: IoSchool, label: 'Graduation cap' }, laptop: { Icon: IoLaptop, label: 'Laptop' }, camera: { Icon: IoCamera, label: 'Camera' },
  medkit: { Icon: IoMedkit, label: 'Medical' }, barbell: { Icon: IoBarbell, label: 'Fitness' }, heart: { Icon: IoHeart, label: 'Heart' }, leaf: { Icon: IoLeaf, label: 'Leaf' },
  film: { Icon: IoFilm, label: 'Film' }, game: { Icon: IoGameController, label: 'Games' }, music: { Icon: IoMusicalNotes, label: 'Music' }, ticket: { Icon: IoTicket, label: 'Ticket' },
  people: { Icon: IoPeople, label: 'People' }, paw: { Icon: IoPaw, label: 'Pets' }, shield: { Icon: IoShield, label: 'Insurance' }, bank: { Icon: IoBusiness, label: 'Building' },
  star: { Icon: IoStar, label: 'Star' }, pricetag: { Icon: IoPricetag, label: 'Tag' },
};
export function Glyph({ name, className }: { name: string; className?: string }) {
  const Icon = name === 'cash' ? IoCash : name === 'card' ? IoCard : ICONS[Object.hasOwn(ICONS, name) ? name : 'pricetag']!.Icon;
  return <Icon className={className} aria-hidden />;
}
