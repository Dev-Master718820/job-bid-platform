insert into public.roles (name) values
    ('admin'), ('manager'), ('bidder');

insert into public.bid_statuses (type) values
    ('draft'), ('pending'), ('applied'), ('interviewing'),
    ('offered'), ('accepted'), ('rejected'), ('withdrawn');
