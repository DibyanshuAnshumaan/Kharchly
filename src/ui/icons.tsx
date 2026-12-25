import {
  IoAirplaneOutline, IoBagOutline, IoBarbellOutline, IoBicycleOutline, IoBookOutline, IoBusOutline, IoBusinessOutline, IoCafeOutline,
  IoCameraOutline, IoCarOutline, IoCardOutline, IoCartOutline, IoCashOutline, IoFastFoodOutline, IoFilmOutline, IoFlashOutline,
  IoGameControllerOutline, IoGiftOutline, IoGlobeOutline, IoHeartOutline, IoHomeOutline, IoLaptopOutline, IoLeafOutline, IoMedkitOutline,
  IoMusicalNotesOutline, IoPawOutline, IoPeopleOutline, IoPhonePortraitOutline, IoPricetagOutline, IoReceiptOutline, IoRestaurantOutline, IoSchoolOutline,
  IoShieldOutline, IoShirtOutline, IoStarOutline, IoTicketOutline, IoTrainOutline, IoTvOutline, IoWaterOutline, IoWifiOutline,
} from 'react-icons/io5';

export const ICONS: Record<string, { Icon: (p: any) => any; label: string }> = {
  restaurant: { Icon: IoRestaurantOutline, label: 'Fork and knife' }, cafe: { Icon: IoCafeOutline, label: 'Cup' }, fastfood: { Icon: IoFastFoodOutline, label: 'Fast food' }, cart: { Icon: IoCartOutline, label: 'Cart' },
  bag: { Icon: IoBagOutline, label: 'Bag' }, shirt: { Icon: IoShirtOutline, label: 'Shirt' }, gift: { Icon: IoGiftOutline, label: 'Gift' }, home: { Icon: IoHomeOutline, label: 'House' },
  flash: { Icon: IoFlashOutline, label: 'Electricity' }, water: { Icon: IoWaterOutline, label: 'Water' }, wifi: { Icon: IoWifiOutline, label: 'Wi-Fi' }, phone: { Icon: IoPhonePortraitOutline, label: 'Phone' },
  tv: { Icon: IoTvOutline, label: 'TV' }, receipt: { Icon: IoReceiptOutline, label: 'Receipt' }, car: { Icon: IoCarOutline, label: 'Car' }, bus: { Icon: IoBusOutline, label: 'Bus' },
  train: { Icon: IoTrainOutline, label: 'Train' }, bicycle: { Icon: IoBicycleOutline, label: 'Bicycle' }, airplane: { Icon: IoAirplaneOutline, label: 'Aeroplane' }, globe: { Icon: IoGlobeOutline, label: 'Globe' },
  book: { Icon: IoBookOutline, label: 'Book' }, school: { Icon: IoSchoolOutline, label: 'Graduation cap' }, laptop: { Icon: IoLaptopOutline, label: 'Laptop' }, camera: { Icon: IoCameraOutline, label: 'Camera' },
  medkit: { Icon: IoMedkitOutline, label: 'Medical' }, barbell: { Icon: IoBarbellOutline, label: 'Fitness' }, heart: { Icon: IoHeartOutline, label: 'Heart' }, leaf: { Icon: IoLeafOutline, label: 'Leaf' },
  film: { Icon: IoFilmOutline, label: 'Film' }, game: { Icon: IoGameControllerOutline, label: 'Games' }, music: { Icon: IoMusicalNotesOutline, label: 'Music' }, ticket: { Icon: IoTicketOutline, label: 'Ticket' },
  people: { Icon: IoPeopleOutline, label: 'People' }, paw: { Icon: IoPawOutline, label: 'Pets' }, shield: { Icon: IoShieldOutline, label: 'Insurance' }, bank: { Icon: IoBusinessOutline, label: 'Building' },
  star: { Icon: IoStarOutline, label: 'Star' }, pricetag: { Icon: IoPricetagOutline, label: 'Tag' },
};
export function Glyph({ name, className }: { name: string; className?: string }) {
  const Icon = name === 'cash' ? IoCashOutline : name === 'card' ? IoCardOutline : ICONS[Object.hasOwn(ICONS, name) ? name : 'pricetag']!.Icon;
  return <Icon className={className} aria-hidden />;
}
