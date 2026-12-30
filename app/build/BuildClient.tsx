'use client';

import {
  Box,
  Flex,
  Text,
  Menu,
  Input,
  Textarea,
  NativeSelect,
  Button,
  Field,
  Image,
  Portal,
  Slider,
  Tag,
  Tabs,
  Separator,
  Container,
  VStack,
  Heading,
  HStack,
  SimpleGrid,
  Badge,
} from '@chakra-ui/react';
import { FaArrowLeft, FaDotCircle, FaEllipsisV } from 'react-icons/fa';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, useEffect, Suspense } from 'react';
import { estimatePrice } from '@/lib/price-estimator';
import { convertCurrency } from '@/lib/currency-converter';
import { db } from '@/lib/firebase';
import { collection, addDoc, query, where, getDocs, doc, getDoc, writeBatch } from 'firebase/firestore';
import IconBtn from '@/components/buttons/IconBtn';
import { BiEnvelope } from 'react-icons/bi';
import { useScroll } from '@/hooks/useScroll';
import { SITE_CONFIG } from '@/lib/site-config';
import {
  FaTrash,
  FaSearch,
  FaProjectDiagram,
  FaCheckCircle,
  FaSpinner,
  FaTools,
} from 'react-icons/fa';
import { BsSearch } from 'react-icons/bs';

interface buildProps {
  title: string;
  name: string;
  email: string;
  phone: string;
  projectType: string;
  pages: number;
  description: string;
}
const useUnfinishedBuild = () => {
  const [build, setBuild] = useState<buildProps>(() => {
    if (typeof window !== 'undefined') {
      const savedBuild = localStorage.getItem('unfinishedBuild');
      if (savedBuild) {
        try {
          return JSON.parse(savedBuild);
        } catch (error) {
          console.error('Failed to parse unfinished build:', error);
        }
      }
    }
    return {
      title: '',
      name: '',
      email: '',
      phone: '',
      projectType: '',
      pages: 4,
      description: '',
    };
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('unfinishedBuild', JSON.stringify(build));
    }
  }, [build]);

  return [build, setBuild] as const;
};

export default function BuildPage() {
  return (
    <Suspense fallback={<Box>Loading...</Box>}>
      <BuildPageContent />
    </Suspense>
  );
}

function BuildPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [build, setBuild] = useUnfinishedBuild();
  const [estimate, setEstimate] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [convertedPrice, setConvertedPrice] = useState<number | null>(null);
  const [currency, setCurrency] = useState('USD');
  const [priceBreakdown, setPriceBreakdown] = useState<{
    [key: string]: number;
  } | null>(null);
  const [verb, setVerb] = useState('building');
  const [fmtUSDestimate, setUSDestimate] = useState<string | null>(null);
  const [convertedEstimate, setConvertedEstimate] = useState<string | null>(
    null,
  );

  const [trackId, setTrackId] = useState('');
  const [trackedBuild, setTrackedBuild] = useState<any>(null);
  const [showEstimateDetails, setShowEstimateDetails] = useState(false);
  const [isTrackLoading, setIsTrackLoading] = useState(false);

  useEffect(() => {
    document.title = build.title? build.title + ' | PoshCodes' : 'Build with AI | PoshCodes';

    // Check search params for plan data
    const planType = searchParams.get('type');
    const planPages = searchParams.get('pages');

    if (planType || planPages) {
      setBuild((prev) => ({
        ...prev,
        projectType: planType || prev.projectType,
        pages: planPages ? parseInt(planPages) : prev.pages,
      }));
    }
  }, [searchParams, setBuild]);

  const handleChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >,
  ) => {
    const { name, value } = e.target;
    setBuild((prev: buildProps) => ({ ...prev, [name]: value }));
    if (estimate !== null) setEstimate(null);
  };

  const handleSliderChange = (value: number) => {
    setBuild((prev: buildProps) => ({ ...prev, pages: value }));
  };

  const [aiExplanation, setAiExplanation] = useState<string | null>(null);

  const handleCheckEstimate = async () => {
    setIsLoading(true);
    try {
      const response = await fetch('/api/ai-estimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(build),
      });
      const data = await response.json();

      const calculatedPrice = data.estimate || estimatePrice(build).price;
      const breakdown = data.priceBreakdown || estimatePrice(build).priceBreakdown;
      setPriceBreakdown(breakdown);
      setVerb(data.verb || 'building');
      setAiExplanation(data.explanation || null);

      const usdFormatter = new Intl.NumberFormat('en-US', {
        currency: 'USD',
        style: 'currency',
      });
      setUSDestimate(usdFormatter.format(calculatedPrice));

      const { convertedPrice, currency } = await convertCurrency(calculatedPrice);
      setConvertedPrice(convertedPrice);
      setCurrency(currency);

      const convertedFormatter = new Intl.NumberFormat('en-US', {
        currency: currency,
        style: 'currency',
      });
      setConvertedEstimate(convertedFormatter.format(convertedPrice));
      setEstimate(calculatedPrice);
    } catch (err) {
      console.error('Error fetching AI estimate:', err);
      const { price, priceBreakdown, verb } = estimatePrice(build);
      setPriceBreakdown(priceBreakdown);
      setVerb(verb);
      setEstimate(price);
    } finally {
      setIsLoading(false);
      window.document
        .querySelector('#estimate')
        ?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleFinishBuild = async () => {
    if (!buttonCheck || estimate === null) return;
    setIsLoading(true);
    const buildId = (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, '').slice(0, 12).toUpperCase();

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'builds', buildId), {
        ...build,
        estimate,
        convertedPrice,
        currency,
        buildId,
        priceBreakdown,
        status: 'pending',
        createdAt: new Date().toISOString(),
      });
      batch.set(doc(db, 'build_tracking', buildId), {
        buildId,
        title: build.title,
        projectType: build.projectType,
        status: 'pending',
        createdAt: new Date().toISOString(),
      });
      await batch.commit();

      const breakdownText = priceBreakdown
        ? Object.entries(priceBreakdown).map(([key, value]) =>
            `• ${key}: ${new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value)}`
          ).join('\\n')
        : 'Not provided';

      const message = [
        '*New PoshCodes Build Request*',
        `*Project:* ${build.title}`,
        `*Client:* ${build.name}`,
        `*Type:* ${build.projectType}`,
        `*Build ID:* ${buildId}`,
        `*Email:* ${build.email || 'Not provided'}`,
        `*Phone:* ${build.phone || 'Not provided'}`,
        `*Pages:* ${build.pages}`,
        `*Estimate:* ${fmtUSDestimate || 'Pending confirmation'}`,
        '*Breakdown:*',
        breakdownText,
        '*Description:*',
        build.description,
      ].join('\\n');

      const whatsappUrl = `https://wa.me/${SITE_CONFIG.whatsappNumber}?text=${encodeURIComponent(message)}`;
      const whatsappWindow = window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
      if (!whatsappWindow) window.location.assign(whatsappUrl);

      localStorage.removeItem('unfinishedBuild');
      setBuild({ title: '', name: '', email: '', phone: '', projectType: '', pages: 4, description: '' });
      setEstimate(null);
      setPriceBreakdown(null);
      setAiExplanation(null);
    } catch (error) {
      console.error('Error saving build:', error);
      alert('Your request could not be saved. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const clearBuild = () => {
    if (confirm('Are you sure you want to delete this unfinished build?')) {
      setBuild({
        title: '',
        name: '',
        email: '',
        projectType: '',
        pages: 4,
        description: '',
      });
      localStorage.removeItem('unfinishedBuild');
      setEstimate(null);
    }
  };

  const handleTrackBuild = async () => {
    const id = trackId.trim().toUpperCase();
    if (!id) return;
    setIsTrackLoading(true);
    try {
      const snapshot = await getDoc(doc(db, 'build_tracking', id));
      if (snapshot.exists()) {
        setTrackedBuild(snapshot.data());
      } else {
        setTrackedBuild(null);
        alert('Build ID not found.');
      }
    } catch (error) {
      console.error('Unable to track build:', error);
      alert('Unable to retrieve this build status. Please try again.');
    } finally {
      setIsTrackLoading(false);
    }
  };

  const routes = [
    { title: 'Home', link: '/' },
    { title: 'Services', link: '/services' },
    { title: 'courses', link: '/courses' },
    { title: 'Blog', link: '/blog' },
    { title: 'contact', link: '/about' },
  ];

  const buttonCheck =
    build?.description?.trim()?.length > 1 &&
    build?.title?.trim()?.length > 0 &&
    build?.projectType &&
    build?.name?.length > 0 &&
    build?.pages >= 4;

  const isScrolled = useScroll();
  return (
    <Box minH='100svh' h='auto' pb={6} overflowX='hidden'>
      <Flex
        justify='space-between'
        align='center'
        position='sticky'
        top='0'
        backdropFilter={isScrolled ? 'blur(20px) brightness(40%)' : ''}
        background='transparent'
        zIndex='99'
        paddingTop={2}
        px={{ base: 3, md: 5 }}
        height='58px'>
        <IconBtn
          icon={<FaArrowLeft />}
          onClick={() => router.back()}
          ariaLabel='Go Back'
          size='sm'
        />

        <Text
          fontSize={{ base: 'md', md: 'lg' }}
          fontWeight='bold'
          fontFamily={'PoppinsSemi'}
          letterSpacing={'1px'}>
          Build with AI
        </Text>

        <Flex gap={2}>
          <IconBtn
            icon={<FaTrash color='black' />}
            onClick={clearBuild}
            ariaLabel='Delete Build'
            size='sm'
          />

          <Menu.Root>
            <Menu.Trigger>
              <IconBtn
                icon={<FaEllipsisV />}
                ariaLabel='Open Menu'
                size='sm'
              />
            </Menu.Trigger>
            <Portal>
              <Menu.Positioner>
                <Menu.Content
                  padding={4}
                  borderRadius={15}
                  overflow={'hidden'}
                  border='1px solid'
                  color='brandGreen.500'
                  zIndex='modal'>
                  <Menu.ItemGroup marginBottom={1.5}>
                    <Menu.ItemGroupLabel
                      mb={1}
                      fontSize={18}>
                      Go to
                    </Menu.ItemGroupLabel>
                    {routes.map((route) => (
                      <Menu.Item
                        key={route.link}
                        value={route.link}
                        onClick={() => router.push(route.link)}
                        padding='2px'
                        cursor='pointer'
                        borderRadius={12}
                        _hover={{
                          background: 'brandGreen.500/20',
                        }}>
                        <FaDotCircle
                          color='brandGreen.500'
                          size={6}
                        />{' '}
                        {route.title}
                      </Menu.Item>
                    ))}
                  </Menu.ItemGroup>
                  <Menu.Item
                    value='email'
                    onClick={() =>
                      (window.location.href = 'mailto:pasqal.dev@gmail.com')
                    }
                    padding='3px'
                    cursor='pointer'
                    borderRadius={12}
                    _hover={{
                      background: 'brandGreen.500/20',
                    }}>
                    <BiEnvelope /> Email Developer
                  </Menu.Item>
                </Menu.Content>
              </Menu.Positioner>
            </Portal>
          </Menu.Root>
        </Flex>
      </Flex>

      <Tabs.Root
        defaultValue='request'
        variant={'subtle'}
        colorPalette='brandGreen'
        mx={{ base: 2, md: 4 }}
        h='auto'
        justifySelf='center'
        position='sticky'
        top='58px'
        borderTopRadius='lg'
        overflow='visible'
        pb={4}>
        <Tabs.List
          width='100%'
          maxW={'500px'}
          placeSelf={'center'}
          alignSelf={'center'}
          alignItems='center'
          justifyContent='space-between'
          padding={1}
          borderRadius='full'
          gap={1}
          position='sticky'
          top={0}
          mb={3}
          backdropFilter={'blur(20px) brightness(40%)'}
          background='rgba(0, 0, 0, 0.5)'
          zIndex={999}>
          <Tabs.Trigger
            value='request'
            fontSize='sm'
            height='36px'
            width='50%'
            justifyContent='center'
            paddingInline={{ base: 3, md: 5 }}
            borderRadius={'30px'}
            fontWeight='bold'>
            <FaTools style={{ marginRight: '8px' }} /> Request
          </Tabs.Trigger>
          <Tabs.Trigger
            value='track'
            fontSize='lg'
            justifyContent='center'
            height='36px'
            width='50%'
            paddingInline='30px'
            borderRadius={'30px'}
            fontWeight='bold'>
            <FaSearch style={{ marginRight: '8px' }} /> Track
          </Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content
          value='request'
          p={2}>
          <Flex
            direction={{ base: 'column', lg: 'row' }}
            gap={{ base: 4, lg: 6 }}>
            <Box
              flex={1}
              maxWidth={'700px'}
              lg={{
                paddingInlineStart: '20px',
              }}>
              <Field.Root mb={4}>
                <Field.Label
                  fontFamily={'PoppinsSemi'}
                  color='brandGreen.500'
                  fontWeight={'bold'}
                  fontSize='sm'>
                  Title{' '}
                  <span
                    style={{
                      fontSize: '14px',
                      color: 'grey',
                      opacity: 0.8,
                      marginLeft: '5px',
                    }}>
                    (max 50)
                  </span>
                </Field.Label>
                <Flex
                  align='center'
                  wrap='wrap'
                  gap='10px'>
                  <Input
                    name='title'
                    value={build.title}
                    onChange={handleChange}
                    padding={0}
                    width='max-content'
                    maxWidth='300px'
                    maxLength={50}
                    fontSize='md'
                    borderRadius='0'
                    placeholder='Enter project title '
                    _placeholder={{ fontSize: 'sm' }}
                    _focus={{
                      borderBottom: '1px solid ',
                      borderColor: 'brandGreen.500',
                      paddingBottom: '5px',
                    }}
                  />
                  <Input
                    name='name'
                    value={build.name}
                    onChange={handleChange}
                    width='max-content'
                    maxWidth='200px'
                    variant='flushed'
                    placeholder='Your Name (Required)*'
                    required
                    _placeholder={{ fontSize: 'xs', color: 'gray.400' }}
                    borderBottom='1px solid'
                    borderColor='brandGreen.500'
                  />
                  <Input
                    name='email'
                    type='email'
                    value={build.email}
                    onChange={handleChange}
                    width='max-content'
                    maxWidth='250px'
                    variant='flushed'
                    placeholder='Email (Optional)'
                    _placeholder={{ fontSize: '16px', color: 'gray.400' }}
                    borderBottom='1px solid'
                    borderColor='brandGreen.500'
                  />
                  <Input
                    name='phone'
                    type='tel'
                    value={build.phone}
                    onChange={handleChange}
                    width='max-content'
                    maxWidth='220px'
                    variant='flushed'
                    placeholder='WhatsApp number (Optional)'
                    _placeholder={{ fontSize: 'xs', color: 'gray.400' }}
                    borderBottom='1px solid'
                    borderColor='brandGreen.500'
                  />
                  {build.projectType && (
                    <Tag.Root
                      ml={2}
                      padding={1.5}
                      paddingInline={3.5}
                      borderRadius={16}
                      color='brandGreen.500'
                      variant={'subtle'}
                      border='1px solid '
                      borderColor={'brandGreen.500'}>
                      <Tag.Label fontSize={12}>
                        {build.projectType[0].toUpperCase() +
                          build.projectType.slice(1)}
                      </Tag.Label>
                    </Tag.Root>
                  )}
                </Flex>
              </Field.Root>
              <Field.Root mb={4}>
                <Field.Label
                  fontFamily={'PoppinsSemi'}
                  color='brandGreen.500'
                  fontWeight={'bold'}
                  fontSize={20}>
                  Project Type
                </Field.Label>
                <NativeSelect.Root opacity={build.projectType ? 0.6 : 1}>
                  <NativeSelect.Field
                    name='projectType'
                    value={build.projectType}
                    onChange={handleChange}
                    placeholder='Select project type'
                    colorPalette={'brandGreen'}
                    cursor='pointer'
                    title='Select Project Type'
                    aria-label='Select Project Type'>
                    <option value='e-commerce'>E-commerce Website</option>
                    <option value='portfolio'>Portfolio Website</option>
                    <option value='business'>Business Website</option>
                    <option value='webapp'>Web App</option>
                    <option value='data-modeling'>Data Modeling</option>
                    <option value='project-config'>
                      Project Configuration
                    </option>
                    <option value='website-management'>
                      Website Management
                    </option>
                    <option value='tools-integration'>Tools Integration</option>
                  </NativeSelect.Field>
                </NativeSelect.Root>
              </Field.Root>
              <Field.Root mb={4}>
                <Field.Label
                  fontFamily={'PoppinsSemi'}
                  color='brandGreen.500'
                  fontWeight={'bold'}
                  fontSize={20}>
                  Number of Pages:{' '}
                  {build.pages > 4 ? `4 - ${build.pages}pages` : '(4)'}
                </Field.Label>

                <Slider.Root
                  min={4}
                  max={100}
                  value={[build.pages]}
                  onValueChange={(details) =>
                    handleSliderChange(details.value[0])
                  }>
                  <Slider.Control
                    width={'100%'}
                    colorPalette={'red'}>
                    <Slider.Track
                      color={'red'}
                      colorPalette={'green'}>
                      <Slider.Range
                        color='green'
                        colorPalette={'red'}
                      />
                    </Slider.Track>
                    <Slider.Thumb
                      index={0}
                      colorPalette='yellow'
                    />
                  </Slider.Control>
                </Slider.Root>
              </Field.Root>
              <Field.Root mb={4}>
                <Field.Label
                  fontFamily={'PoppinsSemi'}
                  color='brandGreen.500'
                  fontWeight={'bold'}
                  fontSize={20}>
                  Description
                </Field.Label>
                <Textarea
                  name='description'
                  value={build.description}
                  onChange={handleChange}
                  resize={'none'}
                  border={'1px solid green'}
                  borderRadius='15px'
                  borderColor='brandGreen.500/20'
                  width='100%'
                  minHeight={'80px'}
                  maxWidth='500px'
                  height='auto'
                  scrollbar={'hidden'}
                  maxHeight='300px'
                  padding='10px'
                  placeholder='Describe your project'
                  _focus={{
                    height: `${build.description.trim().length / 2}px`,
                    borderColor: 'brandGreen.500',
                  }}
                />
              </Field.Root>
              <Flex
                wrap='wrap'
                gap='10px'>
                <Button
                  onClick={handleCheckEstimate}
                  loading={isLoading}
                  loadingText='Estimating...'
                  borderRadius='md'
                  colorPalette={'brandGreen'}
                  padding={3}
                  paddingInline={4}
                  background={'brandGreen.500'}
                  color='brandGreen.900'
                  fontWeight={'bold'}
                  fontFamily='PoppinsMed'
                  disabled={!buttonCheck || estimate != null}
                  _disabled={{
                    background: 'grey',
                  }}>
                  Check Estimate
                </Button>
              </Flex>
            </Box>
            <Box
              flex={1}
              borderLeft={{ base: 'none', lg: '1px solid grey' }}
              borderColor={'brandGreen.500'}
              lg={{
                paddingInlineStart: '20px',
              }}>
              {estimate ?
                <Box
                  base={{
                    borderTop: '1px solid grey',
                    borderTopColor: 'brandGreen.500',
                    paddingTop: '20px',
                  }}
                  id='estimate'>
                  <Text
                    fontSize='lg'
                    fontWeight='bold'>
                    Your Estimate: {fmtUSDestimate} (
                    {convertedEstimate && convertedEstimate})
                  </Text>
                  <Text
                    mt={2}
                    maxLines={2}
                    textOverflow={'ellipsis'}
                    maxHeight={'50px'}
                    whiteSpace={'collapse'}
                    overflow={'hidden'}>
                    {build.description}
                  </Text>
                  <Text mt={3}>
                    You&apos;re {verb} a {build.projectType} with these
                    features:
                  </Text>
                  <Box mt={2}>
                    <Text
                      fontWeight='bold'
                      fontSize='sm'
                      marginBottom={1}
                      fontFamily={'PoppinsMed'}
                      letterSpacing={'0.6px'}>
                      Price Breakdown:
                    </Text>
                    <Button size='xs' variant='ghost' onClick={() => setShowEstimateDetails(value => !value)}>
                      {showEstimateDetails ? 'Hide breakdown' : 'View price breakdown'}
                    </Button>
                    {showEstimateDetails && priceBreakdown &&
                      Object.entries(priceBreakdown).map(([key, value]) => (
                        <Flex key={key} justify='space-between' gap={3} fontSize='xs' py={1}>
                          <Text textTransform='capitalize'>{key}</Text>
                          <Text fontWeight='medium'>{new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value)}</Text>
                        </Flex>
                      ))}
                  </Box>

                  <Button
                    mt={6}
                    borderRadius={20}
                    colorPalette={'green'}
                    fontFamily='PoppinsMed'
                    disabled={!buttonCheck}
                    placeSelf='center'
                    _disabled={{
                      background: 'grey',
                    }}
                    padding={3}
                    paddingInline={5}
                    onClick={handleFinishBuild} loading={isLoading} loadingText='Saving request...'>
                    Finish Build
                  </Button>
                </Box>
              : <Image
                  display={{ base: 'none', lg: 'block' }}
                  src='/images/logo.png'
                  alt='Passcode Image'
                  maxWidth='500px'
                  placeSelf='center'
                  maxHeight='500px'
                />
              }
            </Box>
          </Flex>
        </Tabs.Content>

        <Tabs.Content
          value='track'
          p={2}>
          <Container maxW='container.md'>
            <VStack
              gap={4}
              align='stretch'
              bg='whiteAlpha.50'
              p={'10px'}
              pt={'20px'}
              borderRadius='3xl'
              border='1px solid'
              borderColor='whiteAlpha.100'>
              <VStack align='start'>
                <Heading
                  size='xl'
                  color='white'>
                  Track Your Project
                </Heading>
                <Text
                  color='gray.400'
                  fontSize={'0.9rem'}>
                  Enter your Build ID to see the current progress and status of
                  your project.
                </Text>
              </VStack>

              <HStack gap={4}>
                <Input
                  placeholder='Enter Build ID'
                  value={trackId}
                  onChange={(e) => setTrackId(e.target.value)}
                  bg='black'
                  border='1px solid'
                  borderColor='brandGreen.500/30'
                  borderRadius='xl'
                  paddingInline={3}
                  size='md'
                  _focus={{ borderColor: 'brandGreen.500' }}
                />
                <Button
                  colorPalette='brandGreen'
                  bgColor='brandGreen.500'
                  borderRadius='2xl'
                  onClick={handleTrackBuild}
                  loading={isTrackLoading}
                  height='40px'
                  fontSize={'10px'}
                  width='40px'
                  px={6}>
                  <BsSearch size='12px' />
                </Button>
              </HStack>

              {trackedBuild && (
                <VStack
                  align='stretch'
                  gap={3}
                  mt={3}
                  p={3}
                  bg='blackAlpha.400'
                  borderRadius='2xl'
                  border='1px solid'
                  borderColor='brandGreen.500/20'>
                  <HStack justify='space-between'>
                    <VStack
                      align='start'
                      gap={1}>
                      <Text
                        fontSize='xs'
                        color='gray.500'>
                        Project Title
                      </Text>
                      <Text
                        fontWeight='bold'
                        fontSize='xl'
                        color='white'>
                        {trackedBuild?.title || 'Title'}
                      </Text>
                    </VStack>
                    <Badge
                      colorPalette={
                        trackedBuild.status === 'complete' ? 'green'
                        : trackedBuild.status === 'progress' ?
                          'blue'
                        : 'yellow'
                      }
                      variant='solid'
                      px={3}
                      py={1}
                      borderRadius='full'>
                      {trackedBuild.status || 'status'}
                    </Badge>
                  </HStack>

                  <Separator borderColor='whiteAlpha.100' />

                  <SimpleGrid
                    columns={2}
                    gap={3}>
                    <VStack
                      align='start'
                      gap={1}>
                      <Text
                        fontSize='xs'
                        color='gray.500'>
                        Client Name
                      </Text>
                      <Text color='white'>{trackedBuild.name || 'Name'}</Text>
                    </VStack>
                    <VStack
                      align='start'
                      gap={1}>
                      <Text
                        fontSize='xs'
                        color='gray.500'>
                        Project Type
                      </Text>
                      <Text
                        color='white'
                        textTransform='capitalize'>
                        {trackedBuild.projectType || 'Type'}
                      </Text>
                    </VStack>
                    <VStack
                      align='start'
                      gap={1}>
                      <Text
                        fontSize='xs'
                        color='gray.500'>
                        Build ID
                      </Text>
                      <Text
                        color='brandGreen.500'
                        fontWeight='mono'>
                        {trackedBuild.buildId || 'ID'}
                      </Text>
                    </VStack>
                    <VStack
                      align='start'
                      gap={1}>
                      <Text
                        fontSize='xs'
                        color='gray.500'>
                        Estimated Price
                      </Text>
                      <Text
                        color='white'
                        fontWeight='bold'>
                        {new Intl.NumberFormat('en-US', {
                          style: 'currency',
                          currency: 'USD',
                        }).format(trackedBuild.estimate || 0)}
                      </Text>
                    </VStack>
                  </SimpleGrid>

                  <Box>
                    <Text
                      fontSize='xs'
                      color='gray.500'
                      mb={3}>
                      Project Status
                    </Text>
                    <HStack
                      gap={4}
                      justify='space-between'>
                      <VStack
                        align='center'
                        flex={1}>
                        <Box
                          p={2}
                          borderRadius='full'
                          bg={
                            trackedBuild.status ? 'brandGreen.500' : 'gray.700'
                          }>
                          <FaCheckCircle color='black' />
                        </Box>
                        <Text fontSize='xs'>Request</Text>
                      </VStack>
                      <Separator
                        flex={1}
                        borderColor={
                          (
                            trackedBuild.status === 'progress' ||
                            trackedBuild.status === 'complete'
                          ) ?
                            'brandGreen.500'
                          : 'gray.700'
                        }
                      />
                      <VStack
                        align='center'
                        flex={1}>
                        <Box
                          p={2}
                          borderRadius='full'
                          bg={
                            (
                              trackedBuild.status === 'progress' ||
                              trackedBuild.status === 'complete'
                            ) ?
                              'brandGreen.500'
                            : 'gray.700'
                          }>
                          {trackedBuild.status === 'progress' ?
                            <FaSpinner className='spinner' />
                          : <FaTools
                              color={
                                trackedBuild.status === 'complete' ?
                                  'black'
                                : 'white'
                              }
                            />
                          }
                        </Box>
                        <Text fontSize='xs'>Building</Text>
                      </VStack>
                      <Separator
                        flex={1}
                        borderColor={
                          trackedBuild.status === 'complete' ?
                            'brandGreen.500'
                          : 'gray.700'
                        }
                      />
                      <VStack
                        align='center'
                        flex={1}>
                        <Box
                          p={3}
                          borderRadius='full'
                          bg={
                            trackedBuild.status === 'complete' ?
                              'brandGreen.500'
                            : 'gray.700'
                          }>
                          <FaCheckCircle
                            color={
                              trackedBuild.status === 'complete' ?
                                'black'
                              : 'white'
                            }
                          />
                        </Box>
                        <Text fontSize='xs'>Delivered</Text>
                      </VStack>
                    </HStack>
                  </Box>
                </VStack>
              )}
            </VStack>
          </Container>
        </Tabs.Content>
      </Tabs.Root>
    </Box>
  );
}
