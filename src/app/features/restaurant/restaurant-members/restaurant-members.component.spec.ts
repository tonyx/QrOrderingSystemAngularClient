import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { RestaurantMembersComponent } from './restaurant-members.component';
import { RestaurantService } from '../../../core/services/restaurant.service';
import { AuthService } from '../../../core/services/auth.service';
import { RestaurantItem } from '../../../core/models/restaurant.models';

describe('RestaurantService member & admin endpoints', () => {
  let service: RestaurantService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), RestaurantService],
    });
    service = TestBed.inject(RestaurantService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('addMember sends JSON-stringified GUID with application/json Content-Type', () => {
    const restaurantId = '11111111-1111-1111-1111-111111111111';
    const memberId = '22222222-2222-2222-2222-222222222222';

    service.addMember(restaurantId, memberId).subscribe();

    const req = httpMock.expectOne(`/api/Restaurant/${restaurantId}/members/add`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBe(JSON.stringify(memberId));
    expect(req.request.headers.get('Content-Type')).toBe('application/json');
    req.flush(null);
  });

  it('removeMember sends JSON-stringified GUID with application/json Content-Type', () => {
    const restaurantId = '11111111-1111-1111-1111-111111111111';
    const memberId = '22222222-2222-2222-2222-222222222222';

    service.removeMember(restaurantId, memberId).subscribe();

    const req = httpMock.expectOne(`/api/Restaurant/${restaurantId}/members/remove`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBe(JSON.stringify(memberId));
    expect(req.request.headers.get('Content-Type')).toBe('application/json');
    req.flush(null);
  });

  it('transferAdmin sends JSON-stringified GUID with application/json Content-Type', () => {
    const restaurantId = '11111111-1111-1111-1111-111111111111';
    const newAdminId = '33333333-3333-3333-3333-333333333333';

    service.transferAdmin(restaurantId, newAdminId).subscribe();

    const req = httpMock.expectOne(`/api/Restaurant/${restaurantId}/admin/transfer`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBe(JSON.stringify(newAdminId));
    expect(req.request.headers.get('Content-Type')).toBe('application/json');
    req.flush(null);
  });
});

describe('RestaurantMembersComponent', () => {
  const restaurantId = '11111111-1111-1111-1111-111111111111';
  const ownerId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const memberId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

  let restaurantServiceSpy: any;
  let authServiceSpy: any;

  const mockRestaurant: RestaurantItem = {
    restaurantId,
    restaurantName: 'Test Bistro',
    admin: ownerId,
    members: [memberId],
  };

  beforeEach(async () => {
    restaurantServiceSpy = {
      getRestaurant: vi.fn().mockReturnValue(of(mockRestaurant)),
      addMember: vi.fn().mockReturnValue(of(void 0)),
      removeMember: vi.fn().mockReturnValue(of(void 0)),
      transferAdmin: vi.fn().mockReturnValue(of(void 0)),
    };

    authServiceSpy = {
      currentUser: signal({
        userId: ownerId,
        email: 'owner@example.com',
        roles: [],
        isPlatformAdmin: false,
      }),
      isAuthenticated: signal(true),
      isPlatformAdmin: signal(false),
      logout: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [RestaurantMembersComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: RestaurantService, useValue: restaurantServiceSpy },
        { provide: AuthService, useValue: authServiceSpy },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ restaurantId }),
            },
          },
        },
      ],
    }).compileComponents();
  });

  it('displays owner email and ID, and displays other members by ID without fabricated User prefix', () => {
    const fixture = TestBed.createComponent(RestaurantMembersComponent);
    fixture.detectChanges();

    const component = fixture.componentInstance;
    expect(component.adminInfo()).toEqual({
      id: ownerId,
      email: 'owner@example.com',
    });
    expect(component.membersInfo()).toEqual([
      {
        id: memberId,
        email: null,
      },
    ]);

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('owner@example.com');
    expect(text).toContain(memberId);
    expect(text).not.toContain(`User ${memberId.substring(0, 8)}`);
  });

  it('rejects non-GUID input (such as an email address) without calling addMember', () => {
    const fixture = TestBed.createComponent(RestaurantMembersComponent);
    fixture.detectChanges();

    const component = fixture.componentInstance;
    component.newMemberEmail.set('newstaff@example.com');
    component.addMember();

    expect(restaurantServiceSpy.addMember).not.toHaveBeenCalled();
    expect(component.actionErrorMessage()).toContain('valid User ID (GUID)');
  });

  it('calls restaurantService.addMember when given a valid GUID', () => {
    const fixture = TestBed.createComponent(RestaurantMembersComponent);
    fixture.detectChanges();

    const component = fixture.componentInstance;
    const validGuid = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
    component.newMemberEmail.set(`  ${validGuid}  `);
    component.addMember();

    expect(restaurantServiceSpy.addMember).toHaveBeenCalledWith(restaurantId, validGuid);
    expect(component.actionSuccessMessage()).toBe('Member added successfully!');
  });

  it('extracts readable messages from ASP.NET Core ProblemDetails and ValidationProblemDetails instead of [object Object]', () => {
    const fixture = TestBed.createComponent(RestaurantMembersComponent);
    fixture.detectChanges();

    const component = fixture.componentInstance;
    const validGuid = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

    restaurantServiceSpy.addMember.mockReturnValueOnce(
      throwError(() => ({
        status: 415,
        error: {
          type: 'https://tools.ietf.org/html/rfc9110#section-15.5.16',
          title: 'Unsupported Media Type',
          status: 415,
        },
      }))
    );

    component.newMemberEmail.set(validGuid);
    component.addMember();
    expect(component.actionErrorMessage()).toBe('Unsupported Media Type');
    expect(component.actionErrorMessage()).not.toContain('[object Object]');

    restaurantServiceSpy.addMember.mockReturnValueOnce(
      throwError(() => ({
        status: 400,
        error: {
          title: 'One or more validation errors occurred.',
          status: 400,
          errors: {
            $: ['The JSON value could not be converted to System.Guid.'],
          },
        },
      }))
    );

    component.newMemberEmail.set(validGuid);
    component.addMember();
    expect(component.actionErrorMessage()).toBe(
      'The JSON value could not be converted to System.Guid.'
    );
    expect(component.actionErrorMessage()).not.toContain('[object Object]');
  });
});
