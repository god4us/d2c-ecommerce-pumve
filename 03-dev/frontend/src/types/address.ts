export interface UserAddress {
  id: string;
  userId: string;
  recipientName: string;
  phone: string;
  provinceName: string;
  cityName: string;
  districtName: string;
  postalCode: string;
  biteshipAreaId: string;
  addressDetail: string;
  isPrimary: boolean;
  createdAt: string;
}

export interface AddressInput {
  recipientName: string;
  phone: string;
  provinceName: string;
  cityName: string;
  districtName: string;
  postalCode: string;
  biteshipAreaId: string;
  addressDetail: string;
  isPrimary: boolean;
}

export interface BiteshipArea {
  id: string;
  name: string;
  provinceName: string;
  cityName: string;
  districtName: string;
  postalCode: string;
}
