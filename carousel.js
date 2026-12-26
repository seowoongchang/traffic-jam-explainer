'use strict';

const photoCarousel = document.querySelector('.intro-photo');
const currentPhoto = photoCarousel.querySelector('.carousel-current');
const previousPreview = photoCarousel.querySelector('.carousel-preview-before');
const nextPreview = photoCarousel.querySelector('.carousel-preview-after');
const photoCredit = photoCarousel.querySelector('figcaption a');
const photoStatus = photoCarousel.querySelector('.carousel-status');

const carouselPhotos = [
  {
    src: currentPhoto.getAttribute("src"),
    alt: currentPhoto.alt,
    source: photoCredit.href,
    credit: photoCredit.textContent,
    position: '40% center',
  },
  {
    src: './assets/traffic-saturday-evening-post.jpg',
    alt: 'An overhead view of cars and buses on several parallel highways.',
    source: 'https://www.saturdayeveningpost.com/wp-content/uploads/satevepost/2019-06-24-traffic-860.jpg',
    credit: 'The Saturday Evening Post'
  },
  {
    src: './assets/traffic-thumbnail-one.jpg',
    alt: 'An aerial view of a freeway interchange packed with traffic.',
    source: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQjqmjjxhco3cJVaIsTqObEgBjgIJm4oJTShmwtEKtKZQ9JnICxu4-tFd2R&s=10',
    credit: 'Google Images',
  },
  {
    src: './assets/traffic-reddit.jpg',
    alt: 'Rows of cars fill a wide highway between forested hills.',
    source: 'https://i.redd.it/sld80kf2lxz61.jpg',
    credit: 'Reddit image link',
  },
  {
    src: './assets/traffic-thumbnail-two.jpg',
    alt: 'Motorcyclists crowd a road alongside buses and vans.',
    source: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSLlFCxyzVqxWPm9dNYppc_11oVD3fcSq-z_OL8IpWFE-vQPerHPgA9ThNl&s=10',
    credit: 'Google Images',
  }
];

var activePhotoIndex = 0;

function carouselPhotoAt(offset) {
  const total = carouselPhotos.length;
  return carouselPhotos[(activePhotoIndex + offset + total) % total];
}

function showCarouselPhoto(direction) {
  if (direction === undefined) direction = 0;
  const total = carouselPhotos.length;
  activePhotoIndex = (activePhotoIndex + direction + total) % total;
  const photo = carouselPhotoAt(0);

  const slots = [
    [previousPreview, -1],
    [currentPhoto, 0],
    [nextPreview, 1],
  ];
  for (const [image, offset] of slots) {
    const entry = carouselPhotoAt(offset);
    image.src = entry.src;
    image.style.objectPosition = entry.position || 'center';
  }

  currentPhoto.alt = photo.alt;
  photoCredit.href = photo.source;
  photoCredit.textContent = photo.credit;

  if (!direction) return;
  photoStatus.textContent = 'Photo ' + (activePhotoIndex + 1) + ' of ' + total + '. ' + photo.alt;
}

photoCarousel.querySelector('.carousel-previous').addEventListener('click', () => showCarouselPhoto(-1));
photoCarousel.querySelector('.carousel-next').addEventListener('click', () => showCarouselPhoto(1));
showCarouselPhoto();
